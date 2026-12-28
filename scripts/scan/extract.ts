// ABOUTME: Reads decompressed dump XML on stdin and writes every sentence that could carry an expired date, as JSON lines.
// ABOUTME: Casts a deliberately wide, rule-free net so detection rules can be revised without re-reading the dump.
import { createWriteStream } from "node:fs";
import { createGzip } from "node:zlib";
import { once } from "node:events";
import { readArticle } from "../../src/scan/prose";
import { dumpPages } from "./pages";

const YEAR = /\b(?:19\d\d|20[0-2]\d)\b/;
const CUE =
  /\b(?:will|shall|expect(?:s|ed|ing)?|scheduled|planned|plan(?:s|ning)?|slated|due|anticipate[sd]?|project(?:s|ed|ion|ions)|intend(?:s|ed)?|aim(?:s|ed|ing)?|hop(?:es|ed|ing)|set (?:to|for)|poised|proposed|upcoming|forthcoming|under construction|under development|as (?:of|at)|as on|currently|presently|at present|present-day|to date|so far|yet to|still|now|estimate[sd]?|target(?:ed|s|ing)?|tentative(?:ly)?|to be|until|most recent(?:ly)?|latest|since|remains?|ongoing|in progress|is|are|has|have)\b/i;
const STRONG =
  /\b(?:will|shall|expect(?:s|ed|ing)?|scheduled|planned|plan(?:s|ning)?|slated|due|anticipate[sd]?|project(?:s|ed|ion|ions)|intend(?:s|ed)?|aim(?:s|ed|ing)?|hop(?:es|ed|ing)|set (?:to|for)|poised|proposed|upcoming|forthcoming|under construction|under development|as (?:of|at)|as on|currently|presently|at present|to date|so far|yet to|estimate[sd]?|target(?:ed|s|ing)?|tentative(?:ly)?|to be|most recent(?:ly)?|latest|ongoing|in progress)\b/i;

/** A present-tense headcount with a year but no "as of", such as "its population is 6,540 (2012)". */
const HEADCOUNT = /\b(?:population|inhabitants|residents|households|students|pupils|employees|members|enrol?lment|speakers)\b/i;
const PRESENT = /\b(?:is|are|has|have|stands)\b/i;
const NUMBER = /\d/;
const YEARS = /\b(?:19|20)\d\d\b/g;
/** Plans in an article about one dated event need no date of their own. */
const EVENT_PLAN = /\b(?:will|shall|(?:is|are|being) (?:\w+ )?(?:expected|scheduled|planned|slated|due|set))\b/;
/** Pages without any of these in their source cannot hold a candidate, so they are not parsed. */
const WORTH_PARSING = new RegExp(`${STRONG.source}|\\{\\{(?:update|as of)|${HEADCOUNT.source}`, "i");

const out = createGzip({ level: 4 });
const file = createWriteStream(process.argv[2]);
out.pipe(file);
let articles = 0, parsed = 0, sentences = 0, kept = 0, failed = 0, weak = 0;

for await (const page of dumpPages(process.stdin)) {
  articles++;
  if (!WORTH_PARSING.test(page.wikitext)) continue;
  parsed++;
  const datedEvent = YEAR.test(page.title);
  let a;
  try {
    a = readArticle(page.wikitext);
  } catch (e) {
    failed++;
    process.stderr.write(`failed ${page.title}: ${(e as Error).message}\n`);
    continue;
  }
  sentences += a.sentences.length;
  const rows: string[] = [];
  a.sentences.forEach((s, i) => {
    if (s.text.length > 1200) return;
    const eventPlan = datedEvent && EVENT_PLAN.test(s.text);
    if (!YEAR.test(s.text) && !eventPlan) return;
    const headcount = HEADCOUNT.test(s.text) && PRESENT.test(s.text) && NUMBER.test(s.text.replace(YEARS, ""));
    if (!STRONG.test(s.text) && !s.tagged && !headcount && !eventPlan) { if (CUE.test(s.text)) weak++; return; }
    const near = (j: number) => a.sentences[j]?.paragraph === s.paragraph ? a.sentences[j].text.slice(0, 600) : "";
    rows.push(JSON.stringify({
      i, s: s.text, h: s.heading, l: s.list ? 1 : 0, p: near(i - 1), n: near(i + 1), r: s.refs, u: s.tagged ? 1 : 0,
    }));
  });
  if (rows.length === 0) continue;
  kept += rows.length;
  const head = JSON.stringify({
    id: page.id, t: page.title, rev: page.revisionId, ts: page.timestamp, sd: a.shortDescription,
    lp: a.livingPerson ? 1 : 0, dp: a.disputed ? 1 : 0, ub: a.updateBanner ? 1 : 0, lead: (a.sentences[0]?.text ?? "").slice(0, 300),
  });
  if (!out.write(`${head.slice(0, -1)},"c":[${rows.join(",")}]}\n`)) await once(out, "drain");
}
out.end();
await once(file, "close");
process.stdout.write(JSON.stringify({ articles, parsed, sentences, kept, weak, failed }) + "\n");
