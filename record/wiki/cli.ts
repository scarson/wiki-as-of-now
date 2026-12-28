// ABOUTME: Reads a list of article titles and writes one promise-to-opening record per article as JSON lines.
// ABOUTME: Resumable; prints progress counts only, because records can hold sealed outcomes.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { buildProject, type WikiProject } from "./history";
import { MediaWiki, sampleRevisions } from "./mediawiki";

const [listFile, outFile, cacheDir, workers = "3"] = process.argv.slice(2);
if (!cacheDir) throw new Error("usage: cli.ts TITLES.txt OUT.jsonl CACHE_DIR [WORKERS]");

const wiki = new MediaWiki(cacheDir);
const done = new Set(existsSync(outFile) ? readFileSync(outFile, "utf8").split("\n").filter(Boolean).map(l => (JSON.parse(l) as { title: string }).title) : []);
const queue = readFileSync(listFile, "utf8").split("\n").map(s => s.trim()).filter(t => t && !done.has(t));
let ok = 0, failed = 0;

async function one(title: string): Promise<WikiProject | { title: string; error: string }> {
  const all = await wiki.list(title);
  if (all.length === 0) return { title, error: "no revisions" };
  const newest = await wiki.contents([all[all.length - 1].id]);
  if (newest.length === 0) return { title, error: "newest text missing" };
  const opened = buildProject(title, newest).outcome_date;
  const wanted = sampleRevisions(all.slice(0, -1), opened);
  return buildProject(title, [...(await wiki.contents(wanted.map(r => r.id))), ...newest]);
}

await Promise.all(Array.from({ length: Number(workers) }, async () => {
  for (let title = queue.shift(); title !== undefined; title = queue.shift()) {
    try {
      appendFileSync(outFile, JSON.stringify(await one(title)) + "\n");
      ok++;
    } catch (e) {
      failed++;
      console.error(`failed: ${title}: ${String(e)}`);
    }
    if ((ok + failed) % 50 === 0) console.log(`${ok} done, ${failed} failed, ${queue.length} left, ${wiki.requests} requests`);
  }
}));
console.log(`finished: ${ok} done, ${failed} failed, ${wiki.requests} requests`);
