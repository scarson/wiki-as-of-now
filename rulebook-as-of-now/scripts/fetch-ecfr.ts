// ABOUTME: Downloads the full CFR, one XML file per title, as it stood on a given date from the official eCFR service.
// ABOUTME: Usage: scripts/run.sh fetch-ecfr <yyyy-mm-dd|latest> [title ...]. Large titles are fetched in pieces and reassembled.
import { existsSync, mkdirSync, renameSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const API = "https://www.ecfr.gov/api/versioner/v1";
/** The service times out on larger pieces of historical text. */
const PIECE_BYTES = 2_500_000;
const PARALLEL = 2;
const run = promisify(execFile);

interface TitleInfo { number: number; reserved: boolean; up_to_date_as_of: string }
interface Node { type: string; identifier: string; label: string; reserved?: boolean; size?: number; children?: Node[] }

async function curl(url: string): Promise<string> {
	const { stdout } = await run("curl", ["-sS", "--fail", "--compressed", "--retry", "3", "--retry-delay", "20", "-m", "240", "--connect-timeout", "30", url], { maxBuffer: 1 << 29 });
	return stdout;
}

const DIV: Record<string, [number, string]> = {
	title: [1, "TITLE"], subtitle: [2, "SUBTITLE"], chapter: [3, "CHAPTER"], subchapter: [4, "SUBCHAP"], part: [5, "PART"], subpart: [6, "SUBPART"], subject_group: [7, "SUBJGRP"],
};
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** Some piece requests are answered with the complete title, which settles the whole download at once. */
class WholeTitle extends Error {
	xml: string;
	constructor(xml: string) { super("whole title"); this.xml = xml; }
}

let active = 0;
const waiting: (() => void)[] = [];
async function limited<T>(work: () => Promise<T>): Promise<T> {
	if (active >= PARALLEL) await new Promise<void>((r) => waiting.push(r));
	active++;
	try { return await work(); } finally { active--; waiting.shift()?.(); }
}

/** Fetches a node whole when small, otherwise rebuilds its wrapper around separately fetched children. */
async function fetchNode(node: Node, date: string, title: number, path: Record<string, string>): Promise<string> {
	if (node.reserved && !node.children?.length) {
		const d = DIV[node.type];
		return d ? `<DIV${d[0]} N="${escape(node.identifier)}" TYPE="${d[1]}"><HEAD>${escape(node.label)}</HEAD></DIV${d[0]}>` : `<DIV8 N="${escape(node.identifier)}" TYPE="SECTION"><HEAD>${escape(node.label)}</HEAD></DIV8>`;
	}
	const here = node.type === "title" ? path : { ...path, [node.type]: node.identifier };
	// The service does not honour subtitle or subchapter filters reliably, so those levels are always split.
	const wrapperOnly = ["title", "subtitle", "subchapter", "subject_group"].includes(node.type);
	const divisible = DIV[node.type] !== undefined && (node.children?.length ?? 0) > 0;
	if (!wrapperOnly && (!divisible || (node.size ?? 0) <= PIECE_BYTES)) {
		const query = new URLSearchParams(Object.entries(here).filter(([k]) => !["subtitle", "subchapter", "subject_group"].includes(k) && !(here.part && k === "chapter"))).toString();
		const xml = await limited(() => curl(`${API}/full/${date}/title-${title}.xml?${query}`));
		if (xml.includes("<DIV1 ")) throw new WholeTitle(xml);
		return xml.replace(/^<\?xml[^>]*\?>\s*/, "");
	}
	const children = await Promise.all((node.children ?? []).map((c) => fetchNode(c, date, title, here)));
	const [n, type] = DIV[node.type];
	return `<DIV${n} N="${escape(node.identifier)}" TYPE="${type}"><HEAD>${escape(node.label)}</HEAD>\n${children.join("\n")}</DIV${n}>`;
}

const [when, ...only] = process.argv.slice(2);
if (!when) throw new Error("usage: fetch-ecfr <yyyy-mm-dd|latest> [title ...]");
const dir = `data/raw/${when}`;
mkdirSync(dir, { recursive: true });
const titles = (JSON.parse(await curl(`${API}/titles.json`)) as { titles: TitleInfo[] }).titles.filter((t) => !t.reserved);
if (when === "latest") writeFileSync(`${dir}/titles.json`, JSON.stringify(titles, null, "\t"));

async function fetchTitle(t: TitleInfo): Promise<void> {
	const file = `${dir}/title-${t.number}.xml`;
	if (existsSync(file)) return;
	const date = when === "latest" ? t.up_to_date_as_of : when;
	const started = Date.now();
	const whole = `${API}/full/${date}/title-${t.number}.xml`;
	try {
		const xml = await curl(whole).catch(async () => {
			console.log(`title ${t.number}: whole download failed, fetching in pieces`);
			const contents = JSON.parse(await curl(`${API}/structure/${date}/title-${t.number}.json`)) as Node;
			try { return `<ECFR>${await fetchNode(contents, date, t.number, {})}</ECFR>`; }
			catch (e) { if (e instanceof WholeTitle) return e.xml; throw e; }
		});
		writeFileSync(`${file}.part`, xml);
		renameSync(`${file}.part`, file);
		console.log(`title ${t.number} ${date} ${(xml.length / 1e6).toFixed(1)} MB in ${Math.round((Date.now() - started) / 1000)}s`);
	} catch (e) {
		console.log(`FAILED title ${t.number} ${date}: ${(e as Error).message.split("\n").slice(0, 3).join(" ").slice(0, 400)}`);
	}
}

const queue = titles.filter((t) => only.length === 0 || only.includes(String(t.number)));
await Promise.all([1, 2].map(async () => { for (let t = queue.shift(); t; t = queue.shift()) await fetchTitle(t); }));
