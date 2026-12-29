// ABOUTME: Draws random builder-agency passages that name only past dates beside a duty but were not listed, to look for misses.
// ABOUTME: Usage: scripts/run.sh misses <date> <as-of> <n> <seed> <batch-size> <out-dir> [titles to skip]. Held-out agencies are never drawn.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { agencyLookup } from "../src/agencies.ts";
import { findDates } from "../src/dates.ts";
import { isSealed } from "../src/holdout.ts";
import type { ParsedTitle } from "../src/parse.ts";

const [date, asOf, n, seed, size, outDir, skipTitles] = process.argv.slice(2);
if (!outDir) throw new Error("usage: misses <date> <as-of> <n> <seed> <batch-size> <out-dir>");
const without = skipTitles?.split(",").map(Number);
const lookup = agencyLookup(JSON.parse(readFileSync("data/agencies.json", "utf8")));
const split = JSON.parse(readFileSync("data/split.json", "utf8"));
const listed = new Set(readFileSync(`data/work/${date}/findings.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((f) => f.kind !== "reference").map((f) => `${f.title}|${f.section}|${f.passage}`));
const CUE = /\b(?:until|through|before|prior to|by|no later than|not later than|on or before|during|for|in|between|expires?|ends?|ending|within)\b/i;
const DUTY = /\b(?:must|shall|may|will|should|is required|are required|applies|apply|is effective)\b/;
const rows: { order: string; item: object }[] = [];
for (const file of readdirSync(`data/work/${date}`).filter((f) => /^title-\d+\.json$/.test(f))) {
	const t = JSON.parse(readFileSync(`data/work/${date}/${file}`, "utf8")) as ParsedTitle;
	for (const s of t.sections) {
		const { parent } = lookup(s.title, s.chapter);
		if (isSealed(parent, split) || (process.env.ONLY_OPENED && !split.opened.includes(parent))) continue;
		for (const p of s.passages) {
			if (without?.includes(s.title) || p.example || p.text.length > 1500 || !/\b(?:19|20)\d\d\b/.test(p.text) || !DUTY.test(p.text) || listed.has(`${s.title}|${s.section}|${p.index}`)) continue;
			const dates = findDates(p.text);
			if (dates.length === 0 || dates.some((d) => d.end >= asOf) || !dates.some((d) => CUE.test(p.text.slice(Math.max(0, d.startOffset - 40), d.startOffset)))) continue;
			const cite = `${s.title} CFR ${s.section}${p.label}`;
			rows.push({ order: createHash("sha256").update(`${seed}:${cite}|${p.index}`).digest("hex"), item: { cite, heading: s.heading, enclosing: p.context.map((c) => c.slice(0, 250)), paragraph: p.text } });
		}
	}
}
console.log(`${rows.length} unlisted passages name only past dates beside a duty`);
const picked = rows.sort((a, b) => a.order.localeCompare(b.order)).slice(0, Number(n)).map((r, i) => ({ n: i + 1, ...r.item }));
mkdirSync(outDir, { recursive: true });
for (let b = 0; b * Number(size) < picked.length; b++) writeFileSync(`${outDir}/batch-${b + 1}.json`, JSON.stringify({ asOf, items: picked.slice(b * Number(size), (b + 1) * Number(size)) }, null, "\t"));
