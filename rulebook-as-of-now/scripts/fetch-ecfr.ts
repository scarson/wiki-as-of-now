// ABOUTME: Downloads the full CFR, one XML file per title, as it stood on a given date from the official eCFR service.
// ABOUTME: Usage: scripts/run.sh fetch-ecfr <yyyy-mm-dd|latest> [title ...]. Skips files already present.
import { existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const API = "https://www.ecfr.gov/api/versioner/v1";
const curl = (url: string, extra: string[] = []) =>
	execFileSync("curl", ["-sS", "--fail", "--compressed", "--retry", "6", "--retry-all-errors", "--retry-delay", "10", "-m", "900", ...extra, url], { maxBuffer: 1 << 30 });

interface TitleInfo { number: number; reserved: boolean; up_to_date_as_of: string }

const [when, ...only] = process.argv.slice(2);
if (!when) throw new Error("usage: fetch-ecfr <yyyy-mm-dd|latest> [title ...]");
mkdirSync("data/raw", { recursive: true });
const titles = (JSON.parse(curl(`${API}/titles.json`).toString()) as { titles: TitleInfo[] }).titles.filter((t) => !t.reserved);
const dir = `data/raw/${when}`;
mkdirSync(dir, { recursive: true });
if (when === "latest") writeFileSync(`${dir}/titles.json`, JSON.stringify(titles, null, "\t"));

for (const t of titles) {
	if (only.length && !only.includes(String(t.number))) continue;
	const file = `${dir}/title-${t.number}.xml`;
	if (existsSync(file)) continue;
	const date = when === "latest" ? t.up_to_date_as_of : when;
	const started = Date.now();
	try {
		curl(`${API}/full/${date}/title-${t.number}.xml`, ["-o", `${file}.part`]);
		renameSync(`${file}.part`, file);
		console.log(`title ${t.number} ${date} ${(statSync(file).size / 1e6).toFixed(1)} MB in ${Math.round((Date.now() - started) / 1000)}s`);
	} catch (e) {
		console.log(`FAILED title ${t.number} ${date}: ${(e as Error).message.split("\n").slice(0, 2).join(" ")}`);
	}
}
