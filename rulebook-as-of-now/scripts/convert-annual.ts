// ABOUTME: Turns a yearly CFR edition from the Government Publishing Office into the per-title XML shape the eCFR service uses.
// ABOUTME: Usage: scripts/run.sh convert-annual <year>. Reads data/raw/zips/CFR-<year>.zip, writes data/raw/annual-<year>/title-N.xml.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { Parser } from "htmlparser2";

const year = process.argv[2];
if (!year) throw new Error("usage: convert-annual <year>");
const zip = `data/raw/zips/CFR-${year}.zip`;
const out = `data/raw/annual-${year}`;
mkdirSync(out, { recursive: true });

const volumes = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n")
	.flatMap((path) => { const m = /title(\d+)-vol(\d+)\.xml$/.exec(path); return m ? [{ path, title: Number(m[1]), volume: Number(m[2]) }] : []; })
	.sort((a, b) => a.title - b.title || a.volume - b.volume);

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attribute = (s: string) => escape(s).replace(/"/g, "&quot;");
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Front matter, tables of contents, running heads and finding aids. */
const DROPPED = new Set(["FMTR", "CFRTOC", "CONTENTS", "EAR", "LRH", "RRH", "PRTPAGE", "PG", "FINDAIDS", "BMTR", "CFRTITLE", "ALPHLIST", "CHAPTI", "GPH", "GID"]);
const KEPT = new Set(["P", "FP", "AUTH", "SOURCE", "CITA", "EDNOTE", "EFFDNOT", "EFFDNOTP", "CROSSREF", "NOTE", "EXAMPLE", "GPOTABLE", "MATH", "FTNT", "EXTRACT"]);

class Edition {
	private xml: string[] = [];
	private chapter = "";
	private openChapter = "";
	private skipped = 0;
	private inContents = 0;
	/** Containers open now, innermost last; each knows how to close itself and whether its heading has been written. */
	private open: { tag: string; close: string; headed: boolean }[] = [];
	private capture: { tag: string; text: string } | null = null;
	private number = "";
	readonly title: number;
	constructor(title: number) { this.title = title; }

	private setChapter(heading: string): void {
		const chapter = /^chapter\s+([ivxlc]+)\b/i.exec(heading);
		const subtitle = /^subtitle\s+([a-z])\b/i.exec(heading);
		if (chapter) this.chapter = `<DIV3 N="${chapter[1].toUpperCase()}" TYPE="CHAPTER">`;
		else if (subtitle) this.chapter = `<DIV2 N="${subtitle[1].toUpperCase()}" TYPE="SUBTITLE">`;
	}
	private enterChapter(): void {
		if (this.chapter === this.openChapter) return;
		this.leaveChapter();
		this.xml.push(this.chapter);
		this.openChapter = this.chapter;
	}
	private leaveChapter(): void {
		if (this.openChapter) this.xml.push(`</${this.openChapter.slice(1, 5)}>`);
		this.openChapter = "";
	}

	read(source: string): void {
		const parser = new Parser({
			onopentag: (name, attrs) => {
				if (DROPPED.has(name)) this.skipped++;
				if (this.skipped) return;
				if (name === "TOC") this.inContents++;
				if (this.capture) return;
				if (name === "HD") { this.capture = { tag: `HD:${attrs.SOURCE ?? ""}`, text: "" }; return; }
				if (this.inContents) return;
				if (["SECTNO", "SUBJECT", "RESERVED", "HEAD"].includes(name)) { this.capture = { tag: name, text: "" }; return; }
				if (["PART", "SUBPART", "SECTION", "APPENDIX", "SUBJGRP"].includes(name)) {
					if (name === "PART") this.enterChapter();
					this.number = "";
					this.open.push({ tag: name, close: "", headed: false });
					return;
				}
				if (KEPT.has(name)) this.xml.push(`<${name}>`);
			},
			ontext: (data) => {
				if (this.skipped) return;
				if (this.capture) this.capture.text += data;
				else if (!this.inContents) this.xml.push(escape(data));
			},
			onclosetag: (name) => {
				if (DROPPED.has(name)) { this.skipped--; return; }
				if (this.skipped) return;
				if (name === "TOC") { this.inContents--; return; }
				if (this.capture) {
					if (this.capture.tag.split(":")[0] === name) { const { tag, text } = this.capture; this.capture = null; this.heading(tag, squash(text)); }
					return;
				}
				if (this.inContents) return;
				if (this.open.at(-1)?.tag === name) { this.xml.push(this.open.pop()!.close); return; }
				if (KEPT.has(name)) this.xml.push(`</${name}>\n`);
			},
		}, { xmlMode: true, decodeEntities: true });
		parser.write(source);
		parser.end();
	}

	private heading(tag: string, text: string): void {
		if (tag.startsWith("HD:")) this.setChapter(text);
		if (this.inContents) return;
		const top = this.open.at(-1);
		if (tag === "SECTNO") { this.number = text.replace(/^§+\s*/, "").replace(/\s/g, ""); return; }
		if (top && !top.headed) {
			const start = (div: string, type: string, n: string, head: string) => {
				top.close = `</${div}>\n`;
				top.headed = true;
				this.xml.push(`<${div} N="${attribute(n)}" TYPE="${type}"><HEAD>${escape(head)}</HEAD>\n`);
			};
			if (top.tag === "PART") return start("DIV5", "PART", /^PARTS?\s+(\S+?)[—-]/i.exec(text)?.[1] ?? /^PARTS?\s+([\w.]+)/i.exec(text)?.[1] ?? "", text);
			if (top.tag === "SUBPART") return start("DIV6", "SUBPART", /^Subpart\s+([\w]+)/i.exec(text)?.[1] ?? "", text);
			if (top.tag === "SUBJGRP") return start("DIV7", "SUBJGRP", "", text);
			if (top.tag === "SECTION") return start("DIV8", "SECTION", this.number, `§ ${this.number} ${text}`);
			if (top.tag === "APPENDIX") return start("DIV9", "APPENDIX", text, text);
		}
		const name = tag.startsWith("HD:") ? tag.slice(3) : "";
		if (/^(?:HED|HD[1-3])$/.test(name)) this.xml.push(`<${name}>${escape(text)}</${name}>`);
	}

	finish(): string {
		this.leaveChapter();
		return `<ECFR><DIV1 N="${this.title}" TYPE="TITLE">${this.xml.join("")}</DIV1></ECFR>`;
	}
}

for (const title of new Set(volumes.map((v) => v.title))) {
	const edition = new Edition(title);
	for (const v of volumes.filter((v) => v.title === title)) edition.read(execFileSync("unzip", ["-p", zip, v.path], { encoding: "utf8", maxBuffer: 1 << 29 }));
	const xml = edition.finish();
	writeFileSync(`${out}/title-${title}.xml`, xml);
	console.log(`title ${title}: ${(xml.length / 1e6).toFixed(1)} MB`);
}
