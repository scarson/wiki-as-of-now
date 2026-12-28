// ABOUTME: Draws a random sample of publishable findings with full surrounding text, split into reviewer batches.
// ABOUTME: Usage: scripts/run.sh sample <date> <as-of> <builder|held-out> <dated|reference|all> <n> <seed> <batch-size> <out-dir>
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Existence } from "../src/evidence.ts";
import type { ParsedTitle } from "../src/parse.ts";
import { toPublicRecord } from "../src/publish.ts";
import type { LocatedFinding } from "../src/scan.ts";

const [date, asOf, side, kinds, n, seed, size, outDir] = process.argv.slice(2);
if (!outDir) throw new Error("usage: sample <date> <as-of> <builder|held-out> <dated|reference|all> <n> <seed> <batch-size> <out-dir>");
const lines = (p: string) => (existsSync(p) ? readFileSync(p, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : []);
const existence = new Map<string, Existence>(lines("data/existence.jsonl").map((e) => [e.target, e]));
type Row = LocatedFinding & { agency: string; heldOut: boolean };
const rank = (id: string) => createHash("sha256").update(`${seed}:${id}`).digest("hex");
const picked = (lines(`data/work/${date}/findings.jsonl`) as Row[])
	.filter((f) => f.heldOut === (side === "held-out") && (kinds === "all" || (kinds === "reference") === (f.kind === "reference")))
	.flatMap((f) => { const r = toPublicRecord(f, existence); return r ? [{ f, r, order: rank(r.id) }] : []; })
	.sort((a, b) => a.order.localeCompare(b.order)).slice(0, Number(n));

const titles = new Map<number, ParsedTitle>();
const text = (f: Row) => {
	if (!titles.has(f.title)) titles.set(f.title, JSON.parse(readFileSync(`data/work/${date}/title-${f.title}.json`, "utf8")));
	const s = titles.get(f.title)!.sections.find((s) => s.section === f.section && s.heading === f.heading && s.passages[f.passage]);
	const cut = (t: string | undefined, max: number) => (t && t.length > max ? `${t.slice(0, max)} [cut]` : t);
	return {
		paragraph: cut(s?.passages[f.passage].text, 4000), before: cut(s?.passages[f.passage - 1]?.text, 700), after: cut(s?.passages[f.passage + 1]?.text, 700),
	};
};
mkdirSync(outDir, { recursive: true });
const items = picked.map(({ f, r }, i) => ({
	n: i + 1, cite: r.cite, heading: f.heading, part: undefined, reason: r.why, trigger: f.trigger, ...(f.target ? { target: f.target } : {}),
	listed: r.quote, enclosing: f.context.map((c) => c.slice(0, 500)), ...text(f), kind: f.kind, id: r.id,
}));
for (let b = 0; b * Number(size) < items.length; b++) {
	writeFileSync(`${outDir}/batch-${b + 1}.json`, JSON.stringify({ asOf, items: items.slice(b * Number(size), (b + 1) * Number(size)) }, null, "\t"));
}
console.log(`${items.length} items in ${Math.ceil(items.length / Number(size))} batches`);
