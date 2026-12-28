// ABOUTME: Turns fetched page copies into short reading batches: a few word-for-word passages per claim and page.
// ABOUTME: Usage: node passages.mjs claims.jsonl urlmap.json pages.jsonl[.gz] out-prefix [claims per batch]
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { findPassages } from "../../src/sources/passages";
import { isCircularSource } from "../../src/research/source-exclusion";

interface Claim { k: number; title: string; kind: string; sentence: string; due: string; heading: string; shortDescription: string; lead: string; previous: string; next: string }
interface Page { url: string; captured?: string; title?: string; published?: string; text?: string; failed?: string }
const [claimsFile, mapFile, pagesFile, prefix, per = "10"] = process.argv.slice(2);
const claims = readFileSync(claimsFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Claim);
const urlMap = JSON.parse(readFileSync(mapFile, "utf8")) as Record<string, [number, number][]>;
const byClaim = new Map<number, { page: Page; rank: number; passages: string[] }[]>();
const byNumber = new Map(claims.map((c) => [c.k, c]));
const MIRROR = /\bfrom Wikipedia\b|\bWikipedia, the free encyclopedia\b|\bWikipedia contributors\b/i;

const raw = createReadStream(pagesFile);
for await (const line of createInterface({ input: pagesFile.endsWith(".gz") ? raw.pipe(createGunzip()) : raw, crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const page = JSON.parse(line) as Page;
  if (!page.text || isCircularSource(new URL(page.url).hostname) || MIRROR.test(page.text)) continue;
  for (const [k, rank] of urlMap[page.url] ?? []) {
    const c = byNumber.get(k);
    if (!c || page.text.includes(c.sentence.slice(0, 80))) continue;
    const passages = findPassages({ ...c, plan: c.kind !== "dated_statement" }, page.text, 4);
    if (passages.length === 0) continue;
    const list = byClaim.get(k) ?? [];
    list.push({ page, rank, passages });
    byClaim.set(k, list);
  }
}

const day = (t = "") => (/^\d{8}/.test(t) ? `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}` : t.slice(0, 10));
const key: object[] = [];
const items: string[] = [];
for (const c of claims) {
  const found = (byClaim.get(c.k) ?? []).sort((a, b) => a.rank - b.rank).slice(0, 5);
  if (found.length === 0) continue;
  let n = 0;
  const blocks = found.map(({ page, passages }) => {
    const lines = passages.map((text) => {
      n++;
      key.push({ k: c.k, p: `p${n}`, url: page.url, title: page.title ?? "", published: page.published ?? "", captured: day(page.captured), text });
      return `[p${n}] ${text}`;
    });
    return `PAGE ${page.url}\nTitle: ${page.title ?? ""} | Published: ${page.published || "not stated"} | Copy taken: ${day(page.captured)}\n${lines.join("\n")}`;
  });
  items.push(`### ${c.k}\nArticle: ${c.title} — ${(c.shortDescription || c.lead).slice(0, 160)}\nSection: ${c.heading || "(lead)"}\nCLAIM: ${c.sentence}\nAfter: ${c.next.slice(0, 200)}\n\n${blocks.join("\n\n")}\n`);
}
writeFileSync(`${prefix}.passages.jsonl`, key.map((x) => JSON.stringify(x)).join("\n") + "\n");
for (let b = 0; b * Number(per) < items.length; b++) writeFileSync(`${prefix}.read${b}.txt`, items.slice(b * Number(per), (b + 1) * Number(per)).join("\n"));
process.stdout.write(JSON.stringify({ claims: claims.length, withPassages: items.length, passages: key.length, batches: Math.ceil(items.length / Number(per)) }) + "\n");
