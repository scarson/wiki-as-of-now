// ABOUTME: Applies the sealed held-out agency rule to the real agency list and records the outcome once.
// ABOUTME: Uses only section counts from today's CFR; refuses to overwrite an existing split.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { agencyLookup } from "../src/agencies.ts";
import { chooseRound, isHeldOut } from "../src/holdout.ts";
import type { ParsedTitle } from "../src/parse.ts";

const target = "data/split.json";
const fixedRound = Number(process.argv[2]) || null; // recomputes the table for an already fixed round
if (existsSync(target) && !fixedRound) throw new Error(`${target} already exists; the split is fixed`);
const lookup = agencyLookup(JSON.parse(readFileSync("data/raw/agencies.json", "utf8")).agencies);
const counts = new Map<string, number>();
for (const f of readdirSync("data/work/latest").filter((f) => /^title-\d+\.json$/.test(f))) {
	const t = JSON.parse(readFileSync(`data/work/latest/${f}`, "utf8")) as ParsedTitle;
	for (const s of t.sections) {
		const { parent } = lookup(s.title, s.chapter);
		counts.set(parent, (counts.get(parent) ?? 0) + 1);
	}
}
const round = fixedRound ?? chooseRound(counts);
const rows = [...counts].sort((a, b) => b[1] - a[1]).map(([agency, sections]) => ({ agency, sections, side: isHeldOut(agency, round) ? "held-out" : "builder" }));
const held = rows.filter((r) => r.side === "held-out");
const total = rows.reduce((n, r) => n + r.sections, 0);
const heldSections = held.reduce((n, r) => n + r.sections, 0);
writeFileSync(target, JSON.stringify({ round, totalSections: total, heldOutSections: heldSections, agencies: rows }, null, "\t") + "\n");
console.log(`round ${round}: ${held.length} of ${rows.length} agencies held out, ${heldSections} of ${total} sections (${((100 * heldSections) / total).toFixed(1)}%)`);
