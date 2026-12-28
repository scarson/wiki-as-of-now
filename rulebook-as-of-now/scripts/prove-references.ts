// ABOUTME: Looks up official proof for every cross-reference target found by a scan, and caches the answers.
// ABOUTME: Usage: scripts/run.sh prove-references <date|latest>. Safe to stop and restart.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { fromVersions, type Existence, type VersionEntry } from "../src/evidence.ts";
import type { LocatedFinding } from "../src/scan.ts";

const CACHE = "data/existence.jsonl";
const YEARS = [2016, 2013, 2010, 2007, 2004, 2001, 1999, 1997];
const PARALLEL = 10;

const [date] = process.argv.slice(2);
const done = new Set(existsSync(CACHE) ? readFileSync(CACHE, "utf8").trim().split("\n").map((l) => JSON.parse(l).target as string) : []);
const wanted = new Map<string, { title: number; part: string; section: string | null }>();
for (const line of readFileSync(`data/work/${date}/findings.jsonl`, "utf8").trim().split("\n")) {
	const f = JSON.parse(line) as LocatedFinding & { target?: string };
	if (f.kind !== "reference" || !f.target || done.has(f.target)) continue;
	const m = /^(\d+) CFR (part )?(.+)$/.exec(f.target)!;
	wanted.set(f.target, m[2] ? { title: +m[1], part: m[3], section: null } : { title: +m[1], part: m[3].split(".")[0], section: m[3] });
}
console.log(`${wanted.size} targets to look up, ${done.size} already known`);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function get(url: string, redirect: RequestRedirect): Promise<Response> {
	for (let attempt = 1; ; attempt++) {
		try {
			const r = await fetch(url, { redirect, signal: AbortSignal.timeout(60_000) });
			if (r.status !== 429 && r.status < 500) return r;
			if (attempt === 5) return r;
		} catch (e) { if (attempt === 5) throw e; }
		await wait(2000 * 2 ** attempt);
	}
}

async function prove(t: { title: number; part: string; section: string | null }): Promise<Existence> {
	const query = t.section ? `section=${encodeURIComponent(t.section)}` : `part=${encodeURIComponent(t.part)}`;
	const r = await get(`https://www.ecfr.gov/api/versioner/v1/versions/title-${t.title}.json?${query}`, "follow");
	if (r.ok) {
		const found = fromVersions(((await r.json()) as { content_versions: VersionEntry[] }).content_versions);
		if (found.existed) return found;
	}
	for (const year of YEARS) {
		const rest = t.section ? `?sectionnum=${encodeURIComponent(t.section.slice(t.section.indexOf(".") + 1))}&year=${year}` : `?year=${year}`;
		const g = await get(`https://www.govinfo.gov/link/cfr/${t.title}/${encodeURIComponent(t.part)}${rest}`, "manual");
		const edition = g.headers.get("location");
		if (g.status === 302 && edition?.includes("/content/pkg/CFR-")) return { existed: true, lastSeen: String(year), goneSince: null, name: "", edition };
	}
	return { existed: false, lastSeen: null, goneSince: null, name: "" };
}

const queue = [...wanted];
let n = 0;
await Promise.all(Array.from({ length: PARALLEL }, async () => {
	for (let next = queue.shift(); next; next = queue.shift()) {
		const [target, t] = next;
		try {
			appendFileSync(CACHE, JSON.stringify({ target, ...(await prove(t)) }) + "\n");
			if (++n % 250 === 0) console.log(`${n} done`);
		} catch (e) { console.log(`FAILED ${target}: ${(e as Error).message}`); }
	}
}));
console.log(`finished: ${n}`);
