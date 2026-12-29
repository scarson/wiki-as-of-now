// ABOUTME: Writes every paragraph the rules left unlisted that is worth a reader's time, one JSON line each.
// ABOUTME: Usage: scripts/run.sh reader-pool <date> <as-of> <out.jsonl>
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { ParsedTitle } from "../src/parse.ts";
import { worthReading } from "../src/unlisted.ts";

const [date, asOf, outFile] = process.argv.slice(2);
if (!outFile) throw new Error("usage: reader-pool <date> <as-of> <out.jsonl>");
const listed = new Set(readFileSync(`data/work/${date}/findings.jsonl`, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((f) => f.kind !== "reference").map((f) => `${f.title}|${f.section}|${f.passage}`));
const out: string[] = [];
for (const file of readdirSync(`data/work/${date}`).filter((f) => /^title-\d+\.json$/.test(f))) {
	for (const s of (JSON.parse(readFileSync(`data/work/${date}/${file}`, "utf8")) as ParsedTitle).sections) for (const p of s.passages) {
		if (p.example || listed.has(`${s.title}|${s.section}|${p.index}`) || !worthReading(p.text, asOf)) continue;
		out.push(JSON.stringify({ title: s.title, section: s.section, index: p.index, cite: `${s.title} CFR ${s.section}${p.label}`, heading: s.heading, enclosing: p.context.map((c) => c.slice(0, 250)), paragraph: p.text }));
	}
}
writeFileSync(outFile, `${out.join("\n")}\n`);
console.log(`${out.length} paragraphs`);
