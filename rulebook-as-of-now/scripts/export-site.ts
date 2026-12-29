// ABOUTME: Writes the page's data files from a scan plus the cached proof of dead references.
// ABOUTME: Usage: scripts/run.sh export-site [--include-held-out]. Held-out agencies stay off the page until the final check is done.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Existence } from "../src/evidence.ts";
import { toPublicRecord, type PublicRecord } from "../src/publish.ts";
import type { LocatedFinding } from "../src/scan.ts";

const all = process.argv.includes("--include-held-out");
const lines = (p: string) => (existsSync(p) ? readFileSync(p, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
const existence = new Map<string, Existence>(lines("data/existence.jsonl").map((e) => [e.target, e]));
const dated: PublicRecord[] = [];
const references: PublicRecord[] = [];
let unproven = 0;
for (const f of lines("data/work/latest/findings.jsonl") as (LocatedFinding & { agency: string; heldOut: boolean })[]) {
	if (f.heldOut && !all) continue;
	const r = toPublicRecord(f, existence);
	if (!r) unproven++;
	else (r.kind === "reference" ? references : dated).push(r);
}
const newest = (a: PublicRecord, b: PublicRecord) => b.date.localeCompare(a.date);
const write = (name: string, rows: PublicRecord[]) => writeFileSync(`site/${name}`, `[\n${rows.sort(newest).map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
write("dated.json", dated);
write("references.json", references);
console.log(`${dated.length} dated passages, ${references.length} proven dead references, ${unproven} references left out (official records do not show the section ever existed)`);
