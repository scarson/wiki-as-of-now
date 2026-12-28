// ABOUTME: Downloads the official change history of every CFR section, page by page, at a gentle pace.
// ABOUTME: Writes data/raw/versions/title-N.jsonl (one trimmed entry per line); finished titles are skipped.
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";

const API = "https://www.ecfr.gov/api/versioner/v1/versions";
const PARALLEL = 2;
const PAUSE_MS = 300;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Page { meta: { total_pages: string }; content_versions: { date: string; issue_date: string; identifier: string; name: string; part: string; removed: boolean; substantive: boolean; type: string }[] }

async function page(title: number, n: number): Promise<Page> {
	for (let attempt = 0; ; attempt++) {
		const r = await fetch(`${API}/title-${title}.json?page=${n}`, { signal: AbortSignal.timeout(120_000) }).catch(() => null);
		if (r?.ok) return (await r.json()) as Page;
		if (attempt === 7) throw new Error(`title ${title} page ${n}: ${r?.status ?? "no answer"}`);
		await wait(Number(r?.headers.get("retry-after") ?? 0) * 1000 || 5000 * (attempt + 1));
	}
}

mkdirSync("data/raw/versions", { recursive: true });
const queue = Array.from({ length: 50 }, (_, i) => i + 1).filter((t) => t !== 35 && !existsSync(`data/raw/versions/title-${t}.jsonl`));
await Promise.all(Array.from({ length: PARALLEL }, async () => {
	for (let title = queue.shift(); title; title = queue.shift()) {
		const rows: string[] = [];
		for (let n = 1, pages = 1; n <= pages; n++) {
			const p = await page(title, n);
			pages = Number(p.meta.total_pages);
			for (const v of p.content_versions) rows.push(JSON.stringify({ date: v.date, section: v.identifier, part: v.part, name: v.name.replace(/\s+/g, " "), removed: v.removed, substantive: v.substantive, type: v.type }));
			await wait(PAUSE_MS);
		}
		const file = `data/raw/versions/title-${title}.jsonl`;
		writeFileSync(`${file}.part`, rows.join("\n") + "\n");
		renameSync(`${file}.part`, file);
		console.log(`title ${title}: ${rows.length} entries`);
	}
}));
console.log("finished");
