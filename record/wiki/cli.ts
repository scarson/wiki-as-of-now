// ABOUTME: Reads a list of article titles and writes one promise-to-opening record per article as JSON lines.
// ABOUTME: Resumable; prints progress counts only, because records can hold sealed outcomes.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { monthsBetween } from "./dates";
import { buildProject, type WikiProject } from "./history";
import { createdAbout, MediaWiki, sampleRevisions, type PagedRevision } from "./mediawiki";

const [listFile, outFile, cacheDir, workers = "1"] = process.argv.slice(2);
if (!cacheDir) throw new Error("usage: cli.ts TITLES.txt OUT.jsonl CACHE_DIR [WORKERS]");

/** Pages whose id puts their creation this many months past the opening are skipped without asking for their history. */
const SKIP_MARGIN = 12;
const pageMonths = JSON.parse(readFileSync(new URL("../data/page_id_months.json", import.meta.url), "utf8")) as [number, string][];

const wiki = new MediaWiki(cacheDir);
const done = new Set(existsSync(outFile) ? readFileSync(outFile, "utf8").split("\n").filter(Boolean).map(l => (JSON.parse(l) as { title: string }).title) : []);
const queue = readFileSync(listFile, "utf8").split("\n").map(s => s.trim()).filter(t => t && !done.has(t));
let ok = 0, failed = 0;

async function one(title: string, newest: PagedRevision | undefined): Promise<WikiProject | { title: string; error: string }> {
  if (!newest) return { title, error: "newest text missing" };
  const now = buildProject(title, [newest]);
  if (now.outcome_date && monthsBetween(now.outcome_date, createdAbout(newest.pageId, pageMonths)) > SKIP_MARGIN) {
    return { ...now, page_started_after: true };
  }
  const before = (await wiki.list(title, now.outcome_date)).filter(r => r.id !== newest.id);
  if (before.length === 0) return { ...now, page_started_after: true };
  return buildProject(title, [...(await wiki.contents(sampleRevisions(before, now.outcome_date, 50).map(r => r.id))), newest]);
}

await Promise.all(Array.from({ length: Number(workers) }, async () => {
  while (queue.length > 0) {
    const batch = queue.splice(0, 20);
    let pages: Map<string, PagedRevision>;
    try {
      pages = await wiki.newest(batch);
    } catch (e) {
      failed += batch.length;
      console.error(`failed batch from ${batch[0]}: ${String(e)}`);
      continue;
    }
    for (const title of batch) {
      try {
        appendFileSync(outFile, JSON.stringify(await one(title, pages.get(title))) + "\n");
        ok++;
      } catch (e) {
        failed++;
        console.error(`failed: ${title}: ${String(e)}`);
      }
    }
    console.log(`${ok} done, ${failed} failed, ${queue.length} left, ${wiki.requests} requests, ${wiki.refused} refused`);
  }
}));
console.log(`finished: ${ok} done, ${failed} failed, ${wiki.requests} requests`);
