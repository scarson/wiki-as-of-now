// ABOUTME: Checks every proposed quote word for word against its page and writes the sources that pass.
// ABOUTME: Usage: node check-quotes.mjs claims.jsonl passages.jsonl pages.jsonl[.gz] out.jsonl picks.jsonl...
import { createReadStream, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import { evaluateQuote } from "../../src/research/verbatim-check";
import { evaluateRowQuote, type PageTable } from "../../src/sources/table-rows";
import type { UntrustedSourceText } from "../../src/research/source-fetch";

const [claimsFile, passagesFile, pagesFile, outFile, ...pickFiles] = process.argv.slice(2);
const rows = <T>(f: string) => readFileSync(f, "utf8").split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as T);
const claims = new Map(rows<{ k: number; pageId: number; index: number }>(claimsFile).map((c) => [c.k, c]));
interface Passage { k: number; p: string; url: string; title: string; published: string; captured: string; table?: boolean }
const passages = new Map(rows<Passage>(passagesFile).map((p) => [`${p.k}:${p.p}`, p]));
interface Pick { p: string; quote: string; verdict: string }
const wanted = new Map<string, { passage: Passage; pick: Pick }[]>();
const counts: Record<string, number> = { picks: 0, unknown_passage: 0 };
for (const f of pickFiles) for (const r of rows<{ k: number; picks: Pick[] }>(f)) for (const pick of r.picks) {
  counts.picks++;
  const passage = passages.get(`${r.k}:${pick.p}`);
  if (!passage) { counts.unknown_passage++; continue; }
  (wanted.get(passage.url) ?? wanted.set(passage.url, []).get(passage.url)!).push({ passage, pick });
}
const sources = new Map<number, object[]>();
const raw = createReadStream(pagesFile);
for await (const line of createInterface({ input: pagesFile.endsWith(".gz") ? raw.pipe(createGunzip()) : raw, crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const page = JSON.parse(line) as { url: string; text?: string; tables?: PageTable[] };
  if (!page.text) continue;
  for (const { passage, pick } of wanted.get(page.url) ?? []) {
    const { result, header } = passage.table
      ? evaluateRowQuote(page.tables ?? [], pick.quote)
      : { result: evaluateQuote(page.text as unknown as UntrustedSourceText, pick.quote), header: [] };
    counts[result] = (counts[result] ?? 0) + 1;
    if (result !== "matched") continue;
    const list = sources.get(passage.k) ?? sources.set(passage.k, []).get(passage.k)!;
    list.push({ url: passage.url, title: passage.title.slice(0, 160), site: new URL(passage.url).hostname.replace(/^www\./, ""), published: passage.published.slice(0, 10), quote: pick.quote, ...(header.length > 0 && { columns: header.join(" | ") }), captured: passage.captured, checked: true, verdict: pick.verdict === "settles" ? "settles" : "related" });
  }
}
let settled = 0;
const out = [...sources].map(([k, list]) => {
  const { pageId, index } = claims.get(k)!;
  if (list.some((s) => (s as { verdict: string }).verdict === "settles")) settled++;
  return JSON.stringify({ pageId, index, sources: list });
});
writeFileSync(outFile, out.join("\n") + (out.length ? "\n" : ""));
process.stdout.write(JSON.stringify({ claims: claims.size, sourced: sources.size, settled, ...counts }) + "\n");
