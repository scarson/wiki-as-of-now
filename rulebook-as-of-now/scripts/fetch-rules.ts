// ABOUTME: Downloads final rules whose text speaks of obsolete, expired or outdated provisions, with their full text.
// ABOUTME: Usage: scripts/run.sh fetch-rules <from> <to>. Writes data/raw/rules/<document>.json; restartable.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const [from, to] = process.argv.slice(2);
if (!to) throw new Error("usage: fetch-rules <from yyyy-mm-dd> <to yyyy-mm-dd>");
const TERMS = ["obsolete", "expired", "outdated", "\"no longer applicable\"", "\"no longer necessary\"", "\"no longer in effect\"", "\"has passed\"", "\"have passed\"", "\"no longer relevant\"", "\"no longer needed\""];
const FIELDS = ["document_number", "title", "effective_on", "publication_date", "cfr_references", "agencies", "html_url", "citation", "abstract"];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Doc { document_number: string; publication_date: string; cfr_references: { title: number; part: number | string }[]; [k: string]: unknown }

async function get(url: string): Promise<Response> {
	for (let attempt = 0; ; attempt++) {
		const r = await fetch(url, { signal: AbortSignal.timeout(90_000) }).catch(() => null);
		if (r?.ok) return r;
		if (r?.status === 404 || attempt === 6) throw new Error(`${url}: ${r?.status ?? "no answer"}`);
		await wait(4000 * (attempt + 1));
	}
}

mkdirSync("data/raw/rules", { recursive: true });
const docs = new Map<string, Doc>();
for (const term of TERMS) for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
	const q = new URLSearchParams({ per_page: "1000", "conditions[term]": term, "conditions[publication_date][gte]": year === Number(from.slice(0, 4)) ? from : `${year}-01-01`, "conditions[publication_date][lte]": year === Number(to.slice(0, 4)) ? to : `${year}-12-31` });
	q.append("conditions[type][]", "RULE");
	for (const f of FIELDS) q.append("fields[]", f);
	const page = (await (await get(`https://www.federalregister.gov/api/v1/documents.json?${q}`)).json()) as { count: number; results?: Doc[] };
	if (page.count > 1000) console.log(`warning: ${term} ${year} has ${page.count} results, only 1000 read`);
	for (const d of page.results ?? []) docs.set(d.document_number, d);
}
const queue = [...docs.values()].filter((d) => !existsSync(`data/raw/rules/${d.document_number}.json`));
console.log(`${docs.size} rules, ${queue.length} to download`);
let n = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
	for (let d = queue.pop(); d; d = queue.pop()) {
		try {
			const html = await (await get(`https://www.govinfo.gov/content/pkg/FR-${d.publication_date}/html/${d.document_number}.htm`)).text();
			const text = html.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
			writeFileSync(`data/raw/rules/${d.document_number}.json`, JSON.stringify({ ...d, text }));
			if (++n % 200 === 0) console.log(`${n} downloaded`);
		} catch (e) { console.log(`FAILED ${(e as Error).message}`); }
	}
}));
console.log(`finished: ${n}`);
