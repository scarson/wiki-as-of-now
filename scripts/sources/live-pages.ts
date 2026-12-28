// ABOUTME: Opens public web pages politely and stores their text and table rows, for quote checking.
// ABOUTME: Usage: node live-pages.mjs urls.jsonl pages.jsonl.gz [parallel sites]; obeys robots.txt, one request at a time per site.
import { spawn } from "node:child_process";
import { createWriteStream, readFileSync } from "node:fs";
import { once } from "node:events";
import { createGzip } from "node:zlib";
import { canonicalizeUrl } from "../../src/research/canonicalize-url";
import { normalizeForVerbatim } from "../../src/research/normalize";
import { fetchSourceText } from "../../src/research/source-fetch";
import { isCircularSource } from "../../src/research/source-exclusion";
import { pageMetadata } from "../../src/sources/archived-page";
import { READER_NAMES, robotsAllow } from "../../src/sources/robots";
import { tablesOf } from "../../src/sources/table-rows";

const [input, output, parallel = "24"] = process.argv.slice(2);
const AGENT = "public-page-reader";
const USER_AGENT = `Mozilla/5.0 (compatible; ${AGENT}/1.0)`;
const SITE_PAUSE_MS = 1500;
const MAX_HOPS = 5;
const MAX_KEPT_BYTES = 2_100_000;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Row = { url: string; captured: string; capturedUrl?: string; title?: string; published?: string; text?: string; tables?: object[]; failed?: string };

/** One request through the production reader, which refuses private addresses, odd types and oversized bodies. */
async function open(url: string): Promise<{ text?: string; html: string; reason?: string; location: string; status: number }> {
  const kept: Uint8Array[] = [];
  let size = 0;
  let location = "";
  let status = 0;
  const result = await fetchSourceText(url, {
    userAgent: USER_AGENT,
    fetchImpl: async (u, init) => {
      const r = await fetch(u, { ...init, headers: { ...init.headers, accept: "text/html,text/plain;q=0.9" }, redirect: "manual" });
      status = r.status;
      location = r.headers.get("location") ?? "";
      const copy = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, c) {
          if ((size += chunk.byteLength) <= MAX_KEPT_BYTES) kept.push(chunk);
          c.enqueue(chunk);
        },
      });
      const body = r.body ?? new Blob([]).stream();
      return { status: r.status, headers: r.headers, body: (body as ReadableStream<Uint8Array>).pipeThrough(copy) };
    },
  });
  const html = Buffer.concat(kept).toString("utf8");
  return result.ok ? { text: result.text, html, location, status } : { reason: result.reason, html, location, status };
}

const MAX_PDF_BYTES = 12_000_000;
const MAX_PDF_PAGES = 80;

/** Text of a PDF through the local pdftotext tool; empty when the file is too big, damaged or only pictures. */
async function pdfText(url: string): Promise<string> {
  if (!canonicalizeUrl(url).ok) return "";
  const r = await fetch(url, { headers: { "user-agent": USER_AGENT }, redirect: "error", signal: AbortSignal.timeout(30_000) });
  if (!r.ok || !r.body || !/^application\/pdf/i.test(r.headers.get("content-type") ?? "")) { await r.body?.cancel(); return ""; }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
    if ((size += c.byteLength) > MAX_PDF_BYTES) return "";
    chunks.push(c);
  }
  return new Promise((done) => {
    const tool = spawn("pdftotext", ["-l", String(MAX_PDF_PAGES), "-enc", "UTF-8", "-layout", "-", "-"], { stdio: ["pipe", "pipe", "ignore"], timeout: 20_000 });
    const out: Buffer[] = [];
    tool.stdout.on("data", (b: Buffer) => out.push(b));
    tool.stdin.on("error", () => undefined);
    tool.on("error", () => done(""));
    tool.on("close", (code) => done(code === 0 ? normalizeForVerbatim(Buffer.concat(out).toString("utf8")) : ""));
    tool.stdin.end(Buffer.concat(chunks));
  });
}

const robots = new Map<string, Promise<string>>();
function robotsFor(origin: string): Promise<string> {
  let p = robots.get(origin);
  if (!p) {
    p = open(`${origin}/robots.txt`).then((r) => (r.text ? r.html : ""), () => "");
    robots.set(origin, p);
  }
  return p;
}

async function read(url: string): Promise<Row> {
  const row: Row = { url, captured: new Date().toISOString().slice(0, 10).replace(/-/g, "") };
  let at = url.replace(/^http:/i, "https:");
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    const u = new URL(at);
    if (isCircularSource(u.hostname)) return { ...row, failed: "circular" };
    if (!robotsAllow(await robotsFor(u.origin), READER_NAMES, u.pathname + u.search)) return { ...row, failed: "robots" };
    const r = await open(at);
    if (r.text) return { ...row, capturedUrl: at, ...pageMetadata(r.html), text: r.text, tables: tablesOf(r.html) };
    if (r.reason === "unsupported_content_type") {
      const text = await pdfText(at).catch(() => "");
      return text.trim() ? { ...row, capturedUrl: at, title: decodeURIComponent(u.pathname.split("/").pop() ?? ""), published: "", text } : { ...row, failed: r.reason };
    }
    if (r.reason !== "redirect_not_allowed" || !r.location) return { ...row, failed: r.reason === "http_error" ? `http_${r.status}` : r.reason };
    at = new URL(r.location, at).href.replace(/^http:/i, "https:");
  }
  return { ...row, failed: "too_many_redirects" };
}

const bySite = new Map<string, string[]>();
for (const line of readFileSync(input, "utf8").split("\n")) {
  if (!line.trim()) continue;
  const { url } = JSON.parse(line) as { url: string };
  if (!URL.canParse(url)) continue;
  const host = new URL(url).hostname;
  (bySite.get(host) ?? bySite.set(host, []).get(host)!).push(url);
}
const sites = [...bySite.values()].sort((a, b) => b.length - a.length);
const gz = createGzip({ level: 6 });
const file = createWriteStream(output);
gz.pipe(file);
gz.setMaxListeners(0);
const failures: Record<string, number> = {};
let ok = 0, n = 0, next = 0;
await Promise.all(Array.from({ length: Number(parallel) }, async () => {
  while (next < sites.length) {
    const urls = sites[next++];
    for (const [i, url] of urls.entries()) {
      if (i > 0) await pause(SITE_PAUSE_MS);
      const row = await read(url).catch((e: unknown): Row => ({ url, captured: "", failed: e instanceof TypeError ? "bad_address" : "error" }));
      if (row.failed) failures[row.failed] = (failures[row.failed] ?? 0) + 1;
      else ok++;
      if (!gz.write(JSON.stringify(row) + "\n")) await once(gz, "drain");
      if (++n % 500 === 0) process.stderr.write(JSON.stringify({ n, ok }) + "\n");
    }
  }
}));
gz.end();
await once(file, "close");
// Sites that never finish a response would otherwise keep the process alive.
process.stdout.write(JSON.stringify({ pages: n, ok, failures }) + "\n", () => process.exit(0));
