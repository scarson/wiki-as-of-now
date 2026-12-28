// ABOUTME: Parses downloaded CFR titles for one date into compact section files, in parallel worker processes.
// ABOUTME: Usage: scripts/run.sh index <date|latest>. Writes data/work/<date>/title-N.json; skips finished titles.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { parseTitle } from "../src/parse.ts";

const [date, one] = process.argv.slice(2);
const raw = `data/raw/${date}`;
const work = `data/work/${date}`;
mkdirSync(work, { recursive: true });
if (one) {
	const parsed = parseTitle(readFileSync(`${raw}/title-${one}.xml`, "utf8"));
	const passages = parsed.sections.reduce((n, s) => n + s.passages.length, 0);
	writeFileSync(`${work}/title-${one}.part`, JSON.stringify(parsed));
	renameSync(`${work}/title-${one}.part`, `${work}/title-${one}.json`);
	console.log(`title ${one}: ${parsed.parts.length} parts, ${parsed.sections.length} sections, ${passages} passages`);
} else {
	const queue = readdirSync(raw).flatMap((f) => /^title-(\d+)\.xml$/.exec(f)?.[1] ?? [])
		.filter((n) => !existsSync(`${work}/title-${n}.json`))
		.sort((a, b) => statSync(`${raw}/title-${b}.xml`).size - statSync(`${raw}/title-${a}.xml`).size);
	const next = (): Promise<void> => {
		const n = queue.shift();
		if (!n) return Promise.resolve();
		return new Promise<void>((done) => spawn(process.execPath, ["--max-old-space-size=6000", process.argv[1], date, n], { stdio: "inherit" })
			.on("exit", (code) => { if (code) console.log(`FAILED title ${n}`); done(); })).then(next);
	};
	await Promise.all([next(), next(), next()]);
}
