// ABOUTME: Scores the date detector on passages reviewers searched for misses: how many it now lists, and how many they had passed over.
// ABOUTME: Usage: scripts/run.sh misses-score <dir> [--missed|--extra] [limit]. Prints builder-agency passages only.
import { readdirSync, readFileSync } from "node:fs";
import { detectText } from "../src/detect.ts";

const [dir, show, limit] = process.argv.slice(2);
interface Item { n: number; cite: string; enclosing: string[]; paragraph: string }
const files = readdirSync(dir);
const items: Item[] = []; let asOf = "";
for (const f of files.filter((f) => /^batch-\d+\.json$/.test(f))) { const b = JSON.parse(readFileSync(`${dir}/${f}`, "utf8")); asOf = b.asOf; items.push(...b.items); }
const found = new Map<number, string>();
for (const f of files.filter((f) => /^found-\d+\.jsonl$/.test(f))) for (const l of readFileSync(`${dir}/${f}`, "utf8").split("\n").filter((l) => l.trim())) { const r = JSON.parse(l); found.set(r.n, r.sentence); }
let hit = 0; const extra: string[] = []; const missed: string[] = [];
for (const i of items) {
	const got = detectText(i.paragraph, asOf, i.enclosing);
	if (found.has(i.n)) { if (got.length) hit++; else missed.push(`${i.n} ${i.cite} | ${found.get(i.n)!.slice(0, 260)}`); }
	else if (got.length) extra.push(`${i.n} ${i.cite} [${got[0].kind}: ${got[0].dateText}] ${got[0].sentence.slice(0, 330)}`);
}
console.log(`reviewers found ${found.size} of ${items.length}; now listed ${hit}; listed though passed over ${extra.length}`);
for (const l of (show === "--missed" ? missed : show === "--extra" ? extra : []).slice(0, Number(limit ?? 40))) console.log(l);
