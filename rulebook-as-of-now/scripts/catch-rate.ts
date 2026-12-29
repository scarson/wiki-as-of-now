// ABOUTME: Measures how much of what agencies later removed as obsolete was already on the list made from the frozen copy.
// ABOUTME: Usage: scripts/run.sh catch-rate <frozen> <freeze-date> <end> <end-date> <builder|opened|visible|sealed|unread-years|all> <out.json>
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { agencyLookup } from "../src/agencies.ts";
import { baselineFindings } from "../src/baseline.ts";
import { findDates } from "../src/dates.ts";
import { isSealed } from "../src/holdout.ts";
import type { ParsedTitle, Section } from "../src/parse.ts";
import { endedMatcher } from "../src/ended.ts";
import { goneFrom, namedRemovals } from "../src/removals.ts";
import { scanSection, type LocatedFinding } from "../src/scan.ts";

const [frozen, freezeDate, end, endDate, side, outFile] = process.argv.slice(2);
if (!outFile) throw new Error("usage: catch-rate <frozen> <freeze-date> <end> <end-date> <builder|opened|visible|sealed|unread-years|all> <out.json>");
const lookup = agencyLookup(JSON.parse(readFileSync("data/agencies.json", "utf8")));
const split = JSON.parse(readFileSync("data/split.json", "utf8"));

const opened = (parent: string) => split.opened.includes(parent);
/** "unread-years" is every agency except the opened ones: the builder has read none of their later removals. */
const onSide = (parent: string) => side === "all" ? true : side === "visible" ? !isSealed(parent, split) : side === "opened" ? opened(parent) : side === "unread-years" ? !opened(parent) : side === "sealed" ? isSealed(parent, split) : !isSealed(parent, split) && !opened(parent);

const ended = endedMatcher(JSON.parse(readFileSync("data/ended.json", "utf8")));
const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

interface Rule { document_number: string; title: string; citation: string; html_url: string; publication_date: string; effective_on: string | null; cfr_references: { title: number; part: number | string | null }[]; text: string }
const rules = readdirSync("data/raw/rules").map((f) => JSON.parse(readFileSync(`data/raw/rules/${f}`, "utf8")) as Rule)
	.filter((r) => r.publication_date > freezeDate && r.publication_date <= endDate);

const cache = new Map<string, Map<string, Section[]>>();
function part(copy: string, title: number, number: string): Section[] {
	const key = `${copy}/${title}`;
	if (!cache.has(key)) {
		const byPart = new Map<string, Section[]>();
		const file = `data/work/${copy}/title-${title}.json`;
		if (existsSync(file)) for (const s of (JSON.parse(readFileSync(file, "utf8")) as ParsedTitle).sections) byPart.set(s.part, [...(byPart.get(s.part) ?? []), s]);
		cache.set(key, byPart);
	}
	return cache.get(key)!.get(number) ?? [];
}
const checks = new Map<string, (passage: string) => boolean>();
function isGone(title: number, number: string): (passage: string) => boolean {
	const key = `${title}|${number}`;
	if (!checks.has(key)) checks.set(key, goneFrom(part(end, title, number).flatMap((x) => x.passages.map((p) => p.text))));
	return checks.get(key)!;
}
const has = (copy: string, title: number) => existsSync(`data/work/${copy}/title-${title}.json`);

const listed = new Map<string, LocatedFinding[]>();
for (const line of readFileSync(`data/work/${frozen}/findings.jsonl`, "utf8").trim().split("\n")) {
	const f = JSON.parse(line) as LocatedFinding & { parent: string };
	if (!onSide(f.parent)) continue;
	const key = `${f.title}|${f.section}`;
	listed.set(key, [...(listed.get(key) ?? []), f]);
}

const units: Record<string, unknown>[] = [];
const seen = new Set<string>();
for (const rule of rules.sort((a, b) => a.publication_date.localeCompare(b.publication_date))) {
	for (const r of namedRemovals(rule.text)) {
		const number = r.section.split(".")[0];
		const ref = rule.cfr_references.find((c) => String(c.part) === number) ?? (new Set(rule.cfr_references.map((c) => c.title)).size === 1 ? rule.cfr_references[0] : undefined);
		if (!ref || !has(frozen, ref.title) || !has(end, ref.title)) continue;
		const s = part(frozen, ref.title, number).find((x) => x.section === r.section);
		if (!s || !onSide(lookup(s.title, s.chapter).parent)) continue;
		const key = `${s.title}|${r.section}|${r.label}`;
		if (seen.has(key)) continue;
		const inside = s.passages.filter((p) => !r.label || p.label.startsWith(r.label));
		const gone = inside.filter((p) => isGone(ref.title, number)(p.text));
		if (gone.length === 0) continue;
		seen.add(key);
		const indexes = new Set(gone.map((p) => p.index));
		const hits = (listed.get(`${s.title}|${s.section}`) ?? []).filter((f) => indexes.has(f.passage));
		// The same old text, read as a refreshed list would have read it the day before the rule came out.
		const eve = hits.some((h) => h.kind === "reference") || scanSection(s, dayBefore(rule.publication_date), null, ended).some((f) => indexes.has(f.passage));
		const baseline = baselineFindings(s, freezeDate).filter((f) => indexes.has(f.passage));
		const passedDate = gone.some((p) => findDates(p.text).some((d) => d.end < freezeDate));
		units.push({
			cite: `${s.title} CFR ${s.section}${r.label}`, agency: lookup(s.title, s.chapter).name, sealed: isSealed(lookup(s.title, s.chapter).parent, split), heading: s.heading, rule: rule.citation, ruleUrl: rule.html_url, published: rule.publication_date,
			said: r.sentence, gone: gone.map((p) => p.text.slice(0, 600)).slice(0, 12), gonePassages: gone.length,
			wholeSection: gone.length === s.passages.length, passedDate, caughtDated: hits.some((h) => h.kind !== "reference"), caught: hits.length > 0, caughtByEve: eve, baseline: baseline.length > 0,
			hits: hits.map((h) => `${h.kind}: ${h.trigger}`),
		});
	}
}
writeFileSync(outFile, JSON.stringify(units, null, "\t"));
const show = (name: string, u: Record<string, unknown>[]) => console.log(`${name}: ${u.length} removals; on our list ${u.filter((x) => x.caught).length} (dated ${u.filter((x) => x.caughtDated).length}); the day before the rule ${u.filter((x) => x.caughtByEve).length}; unchanged detector ${u.filter((x) => x.baseline).length}`);
show("all", units);
show("removed text carried a date already past at the freeze", units.filter((u) => u.passedDate));
console.log(`from ${new Set(units.map((u) => u.rule)).size} rules`);
