// ABOUTME: Scans one parsed copy of the CFR and writes every finding, marked builder or held-out.
// ABOUTME: Usage: scripts/run.sh scan <date|latest> <as-of yyyy-mm-dd>. Prints counts for builder agencies only.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { agencyLookup } from "../src/agencies.ts";
import { endedMatcher } from "../src/ended.ts";
import { isHeldOut } from "../src/holdout.ts";
import type { ParsedTitle } from "../src/parse.ts";
import { buildIndex } from "../src/references.ts";
import { scanSection } from "../src/scan.ts";

const [date, asOf] = process.argv.slice(2);
if (!asOf) throw new Error("usage: scan <date|latest> <as-of>");
const lookup = agencyLookup(JSON.parse(readFileSync("data/agencies.json", "utf8")));
const { round } = JSON.parse(readFileSync("data/split.json", "utf8"));
const titles = readdirSync(`data/work/${date}`).filter((f) => /^title-\d+\.json$/.test(f))
	.map((f) => JSON.parse(readFileSync(`data/work/${date}/${f}`, "utf8")) as ParsedTitle);
const index = buildIndex(titles.flatMap((t) => t.sections), titles.flatMap((t) => t.parts));
const ended = endedMatcher(JSON.parse(readFileSync("data/ended.json", "utf8")));
const rows: string[] = [];
const counts: Record<string, number> = {};
let sealed = 0;
for (const t of titles) for (const s of t.sections) {
	const { parent, name } = lookup(s.title, s.chapter);
	const heldOut = isHeldOut(parent, round);
	for (const f of scanSection(s, asOf, index, ended)) {
		if (heldOut) sealed++; else counts[f.kind] = (counts[f.kind] ?? 0) + 1;
		rows.push(JSON.stringify({ heldOut, agency: name, parent, ...f }));
	}
}
writeFileSync(`data/work/${date}/findings.jsonl`, rows.join("\n") + "\n");
console.log(`builder agencies:`, counts, `| sealed findings not shown: ${sealed}`);
