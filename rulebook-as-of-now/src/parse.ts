// ABOUTME: Reads one title of the official eCFR XML into sections and located passages.
// ABOUTME: Tables, source notes and editorial notes are kept out of passages; notes stay on the section as evidence.
import { Parser } from "htmlparser2";

export interface Passage {
	/** Paragraph designator path such as "(a)(1)(ii)", or "" when the paragraph has none. */
	label: string;
	text: string;
	/** Text of each enclosing paragraph, outermost first. */
	context: string[];
	/** True inside a worked example, whose dates belong to a made-up story. */
	example: boolean;
	/** Position within the section. */
	index: number;
}

export interface Section {
	title: number;
	/** Chapter number, or "Subtitle A" for department-wide rules that sit outside any chapter. */
	chapter: string;
	part: string;
	partHeading: string;
	partSource: string;
	partAuthority: string;
	subpart: string;
	subpartHeading: string;
	type: "SECTION" | "APPENDIX" | "SUBJGRP" | "SUBPART" | "PART";
	/** "1412.5", or the appendix name. */
	section: string;
	heading: string;
	history: string;
	notes: string[];
	reserved: boolean;
	passages: Passage[];
}

export interface PartInfo { title: number; chapter: string; part: string; heading: string; reserved: boolean }
export interface ParsedTitle { sections: Section[]; parts: PartInfo[] }

const ROMAN = /^[ivxlcdm]+$/;
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

function romanValue(s: string): number {
	const v: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
	let total = 0;
	for (let i = 0; i < s.length; i++) total += v[s[i]] < (v[s[i + 1]] ?? 0) ? -v[s[i]] : v[s[i]];
	return total;
}

/** Letters run a..z then aa, bb, .. zz. */
function letterValue(s: string): number {
	const c = s.toLowerCase();
	return [...c].every((x) => x === c[0]) ? c.charCodeAt(0) - 96 + 26 * (c.length - 1) : -1;
}

/** Ordinal of a designator at a nesting level (a)(1)(i)(A)(1)(i), or -1 when its shape cannot sit there. */
function ordinal(token: string, level: number): number {
	switch (level) {
		case 0: return /^[a-z]{1,3}$/.test(token) ? letterValue(token) : -1;
		case 1: case 4: return /^\d{1,3}$/.test(token) ? Number(token) : -1;
		case 2: case 5: return ROMAN.test(token) ? romanValue(token) : -1;
		case 3: return /^[A-Z]{1,3}$/.test(token) ? letterValue(token) : -1;
		default: return -1;
	}
}

interface Level { token: string; text: string }

/** Chooses the nesting level of a designator from what precedes it. */
function placeToken(stack: Level[], token: string): number {
	const depth = stack.length;
	// Opening a child list: first ordinal, one level deeper.
	if (depth < 6 && ordinal(token, depth) === 1 && !(depth === 1 && token === "i")) return depth;
	// Continuing a list already open, innermost first.
	for (let level = depth - 1; level >= 0; level--) {
		const value = ordinal(token, level);
		if (value > 0 && value === ordinal(stack[level].token, level) + 1) return level;
	}
	// A child list that skips a level, as in (b)(1) followed by (A).
	for (let level = depth; level <= Math.min(depth + 1, 5); level++) if (ordinal(token, level) === 1) return level;
	// Gaps left by reserved or removed paragraphs.
	for (let level = Math.min(depth, 5); level >= 0; level--) if (ordinal(token, level) > 0) return level;
	return depth;
}

const DESIGNATORS = /^((?:\(\s*[A-Za-z0-9]{1,5}\s*\)\s*)+)/;

function locate(stack: Level[], text: string): void {
	const m = DESIGNATORS.exec(text);
	if (!m) return;
	const tokens = [...m[1].matchAll(/\(\s*([A-Za-z0-9]{1,5})\s*\)/g)].map((t) => t[1]);
	for (const token of tokens) {
		const level = placeToken(stack, token);
		if (ordinal(token, level) < 0) return;
		while (stack.length < level) stack.push({ token: "", text: "" });
		stack.length = level;
		stack.push({ token, text: "" });
	}
	if (stack.length > 0) stack[stack.length - 1].text = text;
}

/** "(b) Example. ...", "Example 3. ...", "(f) Examples. ..." */
const OPENS_EXAMPLE = /^(?:\(\s*[A-Za-z0-9]{1,5}\s*\)\s*)*(?:[^.()]{0,60}\s)?Examples?\b(?:\s*(?:\(?\d+[A-Z]?\)?))?\s*[.:—-]/;

const TEXT_BLOCKS = new Set(["P", "FP", "PSPACE", "FP-1", "FP-2", "FP1-2", "HED", "HD1", "HD2", "HD3", "FP-DASH"]);
/** Containers whose text is never regulation prose. */
const SKIPPED = new Set(["TABLE", "GPOTABLE", "MATH", "FTNT", "DIV", "SCOL2"]);
const NOTES = new Set(["EDNOTE", "EFFDNOT", "EFFDNOTP", "CROSSREF"]);

/** Parses the full XML of one CFR title. */
export function parseTitle(xml: string): ParsedTitle {
	const out: ParsedTitle = { sections: [], parts: [] };
	const at = { title: 0, chapter: "", part: "", partHeading: "", partSource: "", partAuthority: "", subpart: "", subpartHeading: "" };
	const divs: { type: string; n: string }[] = [];
	let section: Section | null = null;
	let stack: Level[] = [];
	let skip = 0;
	let exampleTags = 0;
	/** Paragraph depth at which a run-in example began, or null outside one. */
	let exampleDepth: number | null = null;
	let note: string | null = null;
	let noteText = "";
	let capture: string | null = null; // element whose text is being collected
	let captureDepth = 0;
	let buffer = "";
	/** Heading that runs into the next block, such as "Example 1." or "Note:". */
	let runIn = "";
	let inAuth = false;
	let inSource = false;

	const finishBlock = (name: string, raw: string) => {
		if (name === "HED") { runIn = `${squash(raw)} `; return; }
		const text = squash(runIn + raw);
		runIn = "";
		if (!text) return;
		if (name === "HEAD") {
			const top = divs.at(-1);
			if (!top) return;
			if (section && (top.type === "SECTION" || top.type === "APPENDIX")) {
				section.heading = text;
				section.reserved = /\[Reserved\]\s*\.?$/i.test(text);
			} else if (top.type === "PART") {
				at.partHeading = text;
				out.parts.push({ title: at.title, chapter: at.chapter, part: at.part, heading: text, reserved: /\[Reserved\]/i.test(text) });
			} else if (top.type === "SUBPART") at.subpartHeading = text;
			return;
		}
		if (name === "CITA") { if (section) section.history = squash(`${section.history} ${text}`); return; }
		if (inAuth) { if (!section) at.partAuthority = text.replace(/^Authority:\s*/, ""); return; }
		if (inSource) { if (!section) at.partSource = text.replace(/^Source:\s*/, ""); return; }
		if (!section) return;
		const tagged = exampleTags > 0;
		const labelled = !tagged && DESIGNATORS.test(text);
		if (labelled) locate(stack, text);
		if (exampleDepth !== null && labelled && stack.length <= exampleDepth) exampleDepth = null;
		if (exampleDepth === null && !tagged && OPENS_EXAMPLE.test(text)) exampleDepth = stack.length;
		section.passages.push({
			label: labelled ? stack.filter((l) => l.token).map((l) => `(${l.token})`).join("") : "",
			text,
			context: (labelled ? stack.slice(0, -1) : stack).map((l) => l.text).filter((t) => t !== "" && t !== text),
			example: tagged || exampleDepth !== null,
			index: section.passages.length,
		});
	};

	const parser = new Parser({
		onopentag(name, attrs) {
			if (/^DIV\d$/.test(name)) {
				const type = attrs.TYPE ?? "";
				const n = attrs.N ?? "";
				divs.push({ type, n });
				if (type === "TITLE") at.title = Number(n);
				else if (type === "SUBTITLE") at.chapter = `Subtitle ${n.replace(/ .*/, "")}`;
				else if (type === "CHAPTER") at.chapter = n;
				else if (type === "PART") Object.assign(at, { part: n, partHeading: "", partSource: "", partAuthority: "", subpart: "", subpartHeading: "" });
				else if (type === "SUBPART") Object.assign(at, { subpart: n, subpartHeading: "" });
				else if (type === "SECTION" || type === "APPENDIX") {
					stack = [];
					exampleDepth = null;
					section = { ...at, type, section: n.replace(/^§+\s*/, ""), heading: "", history: "", notes: [], reserved: false, passages: [] };
				}
				return;
			}
			if (SKIPPED.has(name)) skip++;
			if (skip) return;
			if (name === "EXAMPLE") exampleTags++;
			if (NOTES.has(name)) { note = name; noteText = ""; return; }
			if (name === "AUTH") inAuth = true;
			if (name === "SOURCE") inSource = true;
			if (note) return;
			if (capture) { captureDepth++; return; }
			if (name === "HEAD" || name === "CITA" || TEXT_BLOCKS.has(name)) { capture = name; captureDepth = 0; buffer = ""; }
		},
		ontext(data) {
			if (skip) return;
			if (note) noteText += data;
			else if (capture) buffer += data;
		},
		onclosetag(name) {
			if (/^DIV\d$/.test(name)) {
				const closed = divs.pop();
				if (section && (closed?.type === "SECTION" || closed?.type === "APPENDIX")) { out.sections.push(section); section = null; }
				if (closed?.type === "SUBPART") Object.assign(at, { subpart: "", subpartHeading: "" });
				if (closed?.type === "PART") Object.assign(at, { part: "", partHeading: "", partSource: "", partAuthority: "" });
				if (closed?.type === "CHAPTER" || closed?.type === "SUBTITLE") at.chapter = "";
				return;
			}
			if (SKIPPED.has(name)) { skip--; return; }
			if (skip) return;
			if (name === "EXAMPLE") exampleTags--;
			if (note && name === "HED") noteText += " ";
			if (note === name) { if (section) section.notes.push(squash(noteText)); note = null; return; }
			if (note) return;
			if (capture) {
				if (captureDepth > 0) { captureDepth--; return; }
				finishBlock(capture, buffer);
				capture = null;
			}
			if (name === "AUTH") inAuth = false;
			if (name === "SOURCE") inSource = false;
		},
	}, { xmlMode: true, decodeEntities: true });
	parser.write(xml);
	parser.end();
	return out;
}
