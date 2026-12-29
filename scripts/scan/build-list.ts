// ABOUTME: Turns classified claims into the browsable list: reader-ranked shards, an article-title index and a manifest.
// ABOUTME: Streams by byte offset so a million claims fit in memory; the same inputs always give the same bytes.
import { closeSync, createReadStream, existsSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { ExpiredKind } from "../../src/detector/expired";
import type { ListedClaim } from "../../src/scan/classify-article";

/** plain: ordinary JSON. base64: gzip inside a JSON string. binary: raw gzip bytes in .bin files. */
type Encoding = "plain" | "base64" | "binary";

interface CheckedSource {
  url: string; title: string; site: string; published: string; quote: string; captured: string;
  checked: true; verdict: "settles" | "part" | "related";
  /** Column headings, when the quote is a row of a table or data file. */
  columns?: string;
}

const VERDICT_CODE = { related: 0, settles: 1, part: 2 };

const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
const need = (k: string) => { const v = args.get(k); if (!v) throw new Error(`missing --${k}`); return v; };
const claimsPath = need("claims");
const outDir = need("out");
const checkedOn = need("today");
const encoding = (args.get("encoding") ?? "base64") as Encoding;
const budget = Number(args.get("budget-mb") ?? 60) * 1e6;

const KINDS: ExpiredKind[] = ["overdue_plan", "dated_statement", "past_plan", "dated_status"];
const HUMAN = KINDS.length;
const SOURCED = 2 * HUMAN;
const COMBOS = 2 * SOURCED;
const CONTEXT_CHARS = 200;
const FIRST_SHARD_ARTICLES = 60;
const SHARD_RAW_BYTES = encoding === "plain" ? 1_600_000 : 4_500_000;
const TITLES_PER_FILE = 40_000;
const MAX_CONTEXT_FILES = 30;
const MIN_CONTEXT_RAW_BYTES = 900_000;

// ---------------------------------------------------------------- inputs

const views = new Map<number, number>();
const viewsPath = args.get("views");
if (viewsPath && existsSync(viewsPath)) {
  for await (const line of createInterface({ input: createReadStream(viewsPath), crlfDelay: Infinity })) {
    const tab = line.indexOf("\t");
    if (tab > 0) views.set(Number(line.slice(0, tab)), Number(line.slice(tab + 1)));
  }
}

const sources = new Map<string, CheckedSource[]>();
const sourcesPath = args.get("sources");
if (sourcesPath && existsSync(sourcesPath)) {
  for await (const line of createInterface({ input: createReadStream(sourcesPath), crlfDelay: Infinity })) {
    if (!line) continue;
    const s = JSON.parse(line) as { pageId: number; index: number; sources: CheckedSource[] };
    const usable = s.sources.filter((x) => x.checked === true && x.quote && /^https?:\/\//.test(x.url));
    if (usable.length) sources.set(`${s.pageId}:${s.index}`, usable);
  }
}
const statsPath = args.get("stats");
const stats: unknown = statsPath && existsSync(statsPath) ? JSON.parse(readFileSync(statsPath, "utf8")) : {};

// ---------------------------------------------------------------- pass 1: where each article's claims sit

interface Span { pageId: number; views: number; from: number; bytes: number }
const spans: Span[] = [];
const rules = new Set<string>();
const seen = new Set<number>();
{
  let at = 0;
  let rest: Buffer = Buffer.alloc(0);
  const take = (line: Buffer, from: number) => {
    if (line.length === 0) return;
    const c = JSON.parse(line.toString("utf8")) as ListedClaim;
    rules.add(c.rule);
    const last = spans[spans.length - 1];
    if (last && last.pageId === c.pageId) { last.bytes = from + line.length - last.from; return; }
    if (seen.has(c.pageId)) throw new Error(`claims for page ${c.pageId} are not together in the input`);
    seen.add(c.pageId);
    spans.push({ pageId: c.pageId, views: views.get(c.pageId) ?? 0, from, bytes: line.length });
  };
  for await (const chunk of createReadStream(claimsPath, { highWaterMark: 1 << 22 }) as AsyncIterable<Buffer>) {
    const buf = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    let start = 0;
    for (let nl = buf.indexOf(10); nl >= 0; nl = buf.indexOf(10, start)) {
      take(buf.subarray(start, nl), at + start);
      start = nl + 1;
    }
    rest = Buffer.from(buf.subarray(start));
    at += start;
  }
  take(rest, at);
}
seen.clear();
spans.sort((a, b) => b.views - a.views || a.pageId - b.pageId);
const ruleList = [...rules].sort();
const ruleIndex = new Map(ruleList.map((r, i) => [r, i]));

// ---------------------------------------------------------------- output

rmSync(join(outDir, "data"), { recursive: true, force: true });
mkdirSync(join(outDir, "data"), { recursive: true });
let written = 0;
let files = 0;
function emit(name: string, json: string): string {
  const file = `data/${name}.${encoding === "binary" ? "bin" : "json"}`;
  const body = encoding === "plain" ? Buffer.from(json)
    : encoding === "binary" ? gzipSync(json, { level: 9 })
    : Buffer.from(JSON.stringify({ gz: gzipSync(json, { level: 9 }).toString("base64") }));
  writeFileSync(join(outDir, file), body);
  written += body.length;
  files++;
  return file;
}

const fd = openSync(claimsPath, "r");
function readClaims(s: Span): ListedClaim[] {
  const buf = Buffer.alloc(s.bytes);
  readSync(fd, buf, 0, s.bytes, s.from);
  return buf.toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as ListedClaim).sort((a, b) => a.index - b.index);
}

const tail = (s: string) => (s.length > CONTEXT_CHARS ? "…" + s.slice(-CONTEXT_CHARS).replace(/^\S*\s/, "") : s);
const head = (s: string) => (s.length > CONTEXT_CHARS ? s.slice(0, CONTEXT_CHARS).replace(/\s\S*$/, "") + "…" : s);

function mark(c: ListedClaim): [number, number, number, number] {
  const dateAt = c.sentence.indexOf(c.date);
  const lower = c.sentence.toLowerCase();
  const word = new RegExp(`(?<![\\w-])${c.cue.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, "g");
  // The cue nearest the date is the one that governs it.
  let cueAt = -1;
  for (const m of lower.matchAll(word)) if (cueAt < 0 || Math.abs(m.index - dateAt) < Math.abs(cueAt - dateAt)) cueAt = m.index;
  return [cueAt, cueAt < 0 ? 0 : c.cue.length, dateAt, dateAt < 0 ? 0 : c.date.length];
}

/** Counts per filter combination: kind, plus HUMAN if human-only, plus SOURCED if it has a checked source. */
const total = new Array<number>(COMBOS).fill(0);
const years: Record<string, number[]> = {};
const shards: { file: string; articles: number; claims: number; counts: number[]; years: [number, number] }[] = [];
const titles: [string, number][] = [];
let claimCount = 0;

let rows: string[] = [];
let raw = 0, shardClaims = 0, counts = new Array<number>(COMBOS).fill(0), lo = 9999, hi = 0;
const flush = () => {
  if (!rows.length) return;
  const n = String(shards.length).padStart(3, "0");
  const file = emit(`list-${n}`, `[${rows.join(",\n")}]`);
  shards.push({ file, articles: rows.length, claims: shardClaims, counts, years: [lo, hi] });
  rows = []; raw = 0; shardClaims = 0; counts = new Array<number>(COMBOS).fill(0); lo = 9999; hi = 0;
};
for (const s of spans) {
  const claims = readClaims(s);
  const p = claims[0];
  const human = p.livingPerson || p.disputed;
  const out = claims.map((c) => {
    // Human-only articles never carry a prepared source (safe-lane guardrail).
    const src = human ? undefined : sources.get(`${c.pageId}:${c.index}`);
    const kind = KINDS.indexOf(c.kind);
    if (kind < 0) throw new Error(`unknown claim kind ${c.kind}`);
    const combo = kind + (human ? HUMAN : 0) + (src ? SOURCED : 0);
    const dueYear = Number(c.due.slice(0, 4));
    counts[combo]++; total[combo]++; shardClaims++; claimCount++;
    (years[dueYear] ??= new Array<number>(COMBOS).fill(0))[combo]++;
    lo = Math.min(lo, dueYear); hi = Math.max(hi, dueYear);
    const row: unknown[] = [kind, ...mark(c), Number(c.due.replaceAll("-", "")), c.sentence, c.heading, ruleIndex.get(c.rule), c.index, c.tagged ? 1 : 0];
    if (src) row.push(src.map((x) => [VERDICT_CODE[x.verdict], x.url, x.title, x.site, x.published, x.quote, x.captured, ...(x.columns ? [x.columns] : [])]));
    return row;
  });
  const json = JSON.stringify([p.title, p.pageId, p.revisionId, s.views, (p.livingPerson ? 1 : 0) + (p.disputed ? 2 : 0), /^none$/i.test(p.shortDescription) ? "" : p.shortDescription, out]);
  titles.push([p.title, shards.length]);
  rows.push(json);
  raw += Buffer.byteLength(json);
  if (shards.length === 0 ? rows.length >= FIRST_SHARD_ARTICLES : raw >= SHARD_RAW_BYTES) flush();
}
flush();

// Title index: folded and sorted, cut into runs; the manifest holds each run's first key.
const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const keyed = titles.map(([t, shard]) => ({ key: fold(t), t, shard }));
keyed.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.t < b.t ? -1 : 1));
const titleFiles: { file: string; from: string }[] = [];
for (let i = 0; i < keyed.length; i += TITLES_PER_FILE) {
  const run = keyed.slice(i, i + TITLES_PER_FILE);
  titleFiles.push({ file: emit(`titles-${String(titleFiles.length).padStart(3, "0")}`, JSON.stringify(run.map((r) => [r.t, r.shard]))), from: run[0].key });
}
const listBytes = written;

// Context (neighbouring sentences and the article's own references) goes to the most-read articles first, within the budget.
const contextRaw = spans.length === 0 ? 0 : claimCount * 270;
const chunkBytes = Math.max(MIN_CONTEXT_RAW_BYTES, Math.ceil(contextRaw / MAX_CONTEXT_FILES));
const context: { file: string; from: number }[] = [];
let contextArticles = 0;
let contextClaims = 0;
{
  let from = 0, chunk: string[] = [], size = 0, inChunk = 0, largest = 0, full = false;
  const put = () => {
    if (!chunk.length) return;
    const before = written;
    context.push({ file: emit(`context-${String(context.length).padStart(3, "0")}`, `{${chunk.join(",\n")}}`), from });
    largest = Math.max(largest, written - before);
    from += chunk.length; contextArticles = from; contextClaims += inChunk;
    chunk = []; size = 0; inChunk = 0;
    full = written + largest > budget;
  };
  for (const s of spans) {
    const claims = readClaims(s);
    const json = `"${s.pageId}":` + JSON.stringify(claims.map((c) => [tail(c.previous), head(c.next), c.refs.slice(0, 4).map((r) => [r.url, r.title, r.date, r.work])]));
    chunk.push(json); size += Buffer.byteLength(json); inChunk += claims.length;
    if (size >= chunkBytes) { put(); if (full) break; }
  }
  if (!full) put();
}
closeSync(fd);

const manifest = {
  encoding, checkedOn, claims: claimCount, articles: spans.length, counts: total, years, rules: ruleList,
  readersKnown: views.size > 0, contextArticles, contextClaims, shards, titleFiles, context, stats,
};
writeFileSync(join(outDir, "data", "manifest.json"), JSON.stringify(manifest));
files++;
const report = {
  claims: claimCount, articles: spans.length, files, shards: shards.length, titleFiles: titleFiles.length, contextFiles: context.length,
  listMB: +(listBytes / 1e6).toFixed(2), contextMB: +((written - listBytes) / 1e6).toFixed(2), totalMB: +(written / 1e6).toFixed(2),
  claimsWithContext: contextClaims, claimsWithSources: total.slice(SOURCED).reduce((a, b) => a + b, 0), overBudget: written > budget,
};
process.stdout.write(JSON.stringify(report) + "\n");
if (report.overBudget) process.stderr.write(`The list alone is ${report.listMB} MB, over the ${budget / 1e6} MB budget. Nothing was left out.\n`);
