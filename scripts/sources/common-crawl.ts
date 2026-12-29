// ABOUTME: Bulk reader for public web copies in Common Crawl: `lookup` finds captures, `pages` stores their text.
// ABOUTME: Reads index blocks and page records straight from data.commoncrawl.org by byte range, sorted and grouped.
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { createGunzip, createGzip, gunzipSync } from "node:zlib";
import { readArchivedPage } from "../../src/sources/archived-page";
import { ClusterIndex, capturesFor, joinRanges, type Capture, type IndexBlock } from "../../src/sources/capture-index";
import { toSurt } from "../../src/sources/surt";

const BASE = "https://data.commoncrawl.org/";
const UA = "bulk-page-reader/1.0";
const stats = { requests: 0, retries: 0, throttled: 0, bytes: 0, failed: 0 };
const log = (o: object) => process.stderr.write(JSON.stringify(o) + "\n");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The archive answers 403 when asked too often: refusals were seen past roughly 5,000 requests in five minutes.
 * Request starts are spaced to stay under that, and the spacing widens when refusals still come.
 */
let minInterval = 66;
let interval = 110;
let nextStart = 0;
let slowedAt = 0;
function slowDown(): void {
  stats.throttled++;
  if (Date.now() - slowedAt < 10_000) return; // one refusal burst counts once
  slowedAt = Date.now();
  interval = Math.min(1000, interval * 1.5);
  nextStart = Math.max(nextStart, slowedAt + 5_000);
}
async function turn(): Promise<void> {
  const at = Math.max(Date.now(), nextStart);
  nextStart = at + interval;
  await pause(at - Date.now());
}

/** Range request with backoff; null when the object is absent or still failing after the last attempt. */
async function range(path: string, offset?: number, length?: number): Promise<Buffer | null> {
  for (let attempt = 0; attempt < 6; attempt++) {
    await turn();
    stats.requests++;
    try {
      const headers: Record<string, string> = { "user-agent": UA };
      if (offset !== undefined && length !== undefined) headers.range = `bytes=${offset}-${offset + length - 1}`;
      const r = await fetch(BASE + path, { headers, signal: AbortSignal.timeout(length ? 60_000 : 600_000) });
      if (r.ok) {
        const b = Buffer.from(await r.arrayBuffer());
        stats.bytes += b.length;
        interval = Math.max(minInterval, interval * 0.9985);
        if (length === undefined || b.length === length) return b;
      } else {
        await r.body?.cancel();
        if (r.status === 404) return null;
        if (r.status === 403 || r.status === 429 || r.status === 503) slowDown();
      }
    } catch {
      // connection dropped or timed out: retried below
    }
    stats.retries++;
    await pause(500 * 2 ** attempt + Math.random() * 500);
  }
  stats.failed++;
  return null;
}

async function pool<T>(items: T[], size: number, work: (t: T) => Promise<void>): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < items.length) await work(items[next++]);
  }));
}

async function* jsonLines<T>(file: string): AsyncGenerator<T> {
  const raw = createReadStream(file);
  for await (const line of createInterface({ input: file.endsWith(".gz") ? raw.pipe(createGunzip()) : raw, crlfDelay: Infinity })) {
    if (line.trim()) yield JSON.parse(line) as T;
  }
}

interface Found { url: string; surt: string; crawl: string; capture: Capture }

async function clusterFor(crawl: string, dir: string): Promise<ClusterIndex | null> {
  const file = `${dir}/${crawl}.idx`;
  if (!existsSync(file)) {
    const b = await range(`cc-index/collections/${crawl}/indexes/cluster.idx`);
    if (!b) return null;
    writeFileSync(file + ".part", b);
    renameSync(file + ".part", file);
    return new ClusterIndex(b);
  }
  return new ClusterIndex(readFileSync(file));
}

const isPage = (c: Capture) => c.status === 200 && /^(?:text\/(?:html|plain)|application\/xhtml\+xml)/.test(c.mime);

async function lookup(input: string, output: string, crawls: string[], opts: { dir: string; workers: number; every: boolean; keep: boolean }) {
  const urls = new Map<string, Set<string>>();
  let unusable = 0;
  for await (const { url } of jsonLines<{ url: string }>(input)) {
    const s = toSurt(url);
    if (!s) { unusable++; continue; }
    (urls.get(s) ?? urls.set(s, new Set()).get(s)!).add(url);
  }
  mkdirSync(opts.dir, { recursive: true });
  const out = createWriteStream(output);
  let open = new Set(urls.keys());
  log({ keys: open.size, unusable });
  for (const crawl of crawls) {
    const t0 = Date.now();
    const cluster = await clusterFor(crawl, opts.dir);
    if (!cluster) { log({ crawl, missing: true }); continue; }
    const tIdx = Date.now();
    const jobs = new Map<string, { block: IndexBlock; keys: Set<string> }>();
    for (const key of [...open].sort()) {
      for (const block of cluster.blocksFor(key)) {
        const id = `${block.file}:${block.offset}`;
        (jobs.get(id) ?? jobs.set(id, { block, keys: new Set() }).get(id)!).keys.add(key);
      }
    }
    const reads = joinRanges([...jobs.values()].map((j) => j.block), { gap: 6_000_000, span: 48_000_000 });
    const best = new Map<string, Capture>();
    const seen = new Set<string>();
    let unread = 0;
    await pool(reads, opts.workers, async ({ file, offset, length, blocks }) => {
      const data = await range(`cc-index/collections/${crawl}/indexes/${file}`, offset, length);
      if (!data) { unread += blocks.length; return; }
      for (const b of blocks) {
        const block = gunzipSync(data.subarray(b.offset - offset, b.offset - offset + b.length)).toString("utf8");
        for (const [key, captures] of capturesFor(block, jobs.get(`${file}:${b.offset}`)!.keys)) {
          seen.add(key);
          for (const c of captures) {
            const prior = best.get(key);
            if (isPage(c) && (!prior || c.timestamp > prior.timestamp)) best.set(key, c);
          }
        }
      }
    });
    for (const [surt, capture] of best) for (const url of urls.get(surt)!) {
      out.write(JSON.stringify({ url, surt, crawl, capture } satisfies Found) + "\n");
    }
    if (!opts.keep) rmSync(`${opts.dir}/${crawl}.idx`, { force: true });
    log({ crawl, asked: open.size, blocks: jobs.size, reads: reads.length, unread, intervalMs: Math.round(interval), seen: seen.size, pages: best.size, indexSeconds: (tIdx - t0) / 1000, lookupSeconds: (Date.now() - tIdx) / 1000, ...stats });
    if (!opts.every) open = new Set([...open].filter((k) => !best.has(k)));
    if (open.size === 0) break;
  }
  out.end();
  await once(out, "close");
}

async function pages(input: string, output: string, workers: number) {
  const done = new Set<string>();
  const jobs: Found[] = [];
  for await (const f of jsonLines<Found>(input)) {
    const id = `${f.url} ${f.capture.filename}:${f.capture.offset}`;
    if (!done.has(id)) { done.add(id); jobs.push(f); }
  }
  const gz = createGzip({ level: 6 });
  const file = createWriteStream(output);
  gz.pipe(file);
  const t0 = Date.now();
  const reasons: Record<string, number> = {};
  let ok = 0;
  let n = 0;
  await pool(jobs, workers, async ({ url, crawl, capture }) => {
    const rec = await range(capture.filename, capture.offset, capture.length);
    const page = rec ? await readArchivedPage(url, rec) : { ok: false as const, reason: "not_downloaded" };
    const from = { url, crawl, captured: capture.timestamp, capturedUrl: capture.url };
    if (page.ok) ok++;
    else reasons[page.reason] = (reasons[page.reason] ?? 0) + 1;
    const row = page.ok ? { ...from, title: page.title, published: page.published, text: page.text } : { ...from, failed: page.reason };
    if (!gz.write(JSON.stringify(row) + "\n")) await once(gz, "drain");
    if (++n % 1000 === 0) log({ n, ok, seconds: (Date.now() - t0) / 1000, ...stats });
  });
  gz.end();
  await once(file, "close");
  log({ pages: n, ok, failures: reasons, seconds: (Date.now() - t0) / 1000, ...stats });
}

const started = Date.now();
setInterval(() => log({ t: Math.round((Date.now() - started) / 1000), intervalMs: Math.round(interval), ...stats }), 30_000).unref();

const { values: v, positionals: [command] } = parseArgs({
  allowPositionals: true,
  options: {
    in: { type: "string" }, out: { type: "string" }, crawls: { type: "string", default: "" },
    "index-dir": { type: "string", default: "." }, workers: { type: "string", default: "8" }, "min-interval": { type: "string", default: "66" },
    "every-crawl": { type: "boolean", default: false }, "keep-index": { type: "boolean", default: false },
  },
});
if (!v.in || !v.out || (command !== "lookup" && command !== "pages") || (command === "lookup" && !v.crawls)) {
  process.stderr.write("usage: lookup --in urls.jsonl --out captures.jsonl --crawls A,B [--every-crawl] [--keep-index] [--index-dir D] [--workers 8] [--min-interval ms]\n       pages --in captures.jsonl --out pages.jsonl.gz [--workers 8] [--min-interval ms]\n");
  process.exit(2);
}
minInterval = Number(v["min-interval"]);
if (command === "lookup") await lookup(v.in, v.out, v.crawls!.split(","), { dir: v["index-dir"]!, workers: Number(v.workers), every: v["every-crawl"]!, keep: v["keep-index"]! });
else await pages(v.in, v.out, Number(v.workers));
