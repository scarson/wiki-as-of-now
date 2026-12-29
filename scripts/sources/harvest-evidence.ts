// ABOUTME: Reads dump XML on stdin and nominates cited pages for expired claims: later cited sentences about the same subject.
// ABOUTME: Looks in the claim's own article and in every article that names its title in a link.
import { createReadStream, createWriteStream } from "node:fs";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { createGzip } from "node:zlib";
import { readArticle } from "../../src/scan/prose";
import { evidenceScore, prepareClaim, sentenceStems, sourceYear, type PreparedClaim } from "../../src/sources/evidence";
import { dumpPages } from "../scan/pages";

const [claimsFile, outFile] = process.argv.slice(2);
interface Entry extends PreparedClaim { key: string; sentence: string; plan: boolean }
const byTitle = new Map<string, Entry[]>();
for await (const line of createInterface({ input: createReadStream(claimsFile) })) {
  const [pageId, index, title, due, sentence, plan] = JSON.parse(line) as [number, number, string, string, string, 0 | 1];
  const list = byTitle.get(title) ?? [];
  list.push({ key: `${pageId}:${index}`, sentence, plan: plan === 1, ...prepareClaim({ title, sentence, due }) });
  byTitle.set(title, list);
}

const out = createGzip({ level: 4 });
const file = createWriteStream(outFile);
out.pipe(file);
const LINK = /\[\[([^\]|#[\n]{2,120})/g;
const WINDOW = 350;
const firstUpper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
let pages = 0, parsed = 0, nominated = 0;

/** Cheap look at the raw text around a link: is any plan about that subject worth parsing the page for? */
function mayAnswer(wikitext: string, at: number, claims: Entry[]): boolean {
  const near = wikitext.slice(Math.max(0, at - WINDOW), at + WINDOW).toLowerCase();
  return claims.some((c) => {
    if (!c.plan) return false;
    let shared = 0;
    for (const t of c.terms) if (near.includes(t) && ++shared === 2) return true;
    return false;
  });
}

for await (const page of dumpPages(process.stdin)) {
  pages++;
  const subjects = new Set<string>();
  if (byTitle.has(page.title)) subjects.add(page.title);
  for (const m of page.wikitext.matchAll(LINK)) {
    const t = firstUpper(m[1].replace(/_/g, " ").trim());
    if (subjects.has(t)) continue;
    const claims = byTitle.get(t);
    if (claims && mayAnswer(page.wikitext, m.index, claims)) subjects.add(t);
  }
  if (subjects.size === 0) continue;
  parsed++;
  const article = readArticle(page.wikitext);
  for (const s of article.sentences) {
    if (s.refs.length === 0) continue;
    let terms: Set<string> | null = null;
    for (const subject of subjects) {
      const own = subject === page.title;
      const name = subject.replace(/ \(.*\)$/, "").replace(/,.*$/, "");
      if (!own && !s.text.includes(name)) continue;
      for (const claim of byTitle.get(subject) as Entry[]) {
        if (own ? s.text === claim.sentence : !claim.plan) continue;
        terms ??= sentenceStems(s.text);
        const score = evidenceScore(claim, s.text, terms, claim.plan ? claim.dueYear : claim.dueYear + 1);
        if (score < 2) continue;
        const refs = s.refs.filter((r) => (sourceYear(r) ?? claim.dueYear) >= claim.dueYear);
        if (refs.length === 0) continue;
        nominated++;
        if (!out.write(JSON.stringify({ k: claim.key, own: own ? 1 : 0, score, from: page.title, s: s.text.slice(0, 400), r: refs.slice(0, 4) }) + "\n")) await once(out, "drain");
      }
    }
  }
}
out.end();
await once(file, "close");
process.stdout.write(JSON.stringify({ pages, parsed, nominated }) + "\n");
