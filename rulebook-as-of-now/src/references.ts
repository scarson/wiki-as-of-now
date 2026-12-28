// ABOUTME: Finds cross-references to CFR sections or parts that are not in the rulebook as it stands.
// ABOUTME: Works only from an index of the full CFR; a title missing from the index is never judged.
import type { Section } from "./parse.ts";

export interface RulebookIndex {
	/** title -> number before the dot -> known section numbers (value: true when live, false when reserved). */
	sections: Map<number, Map<string, Map<string, boolean>>>;
	parts: Map<number, Map<string, boolean>>;
}

export interface DeadReference {
	/** Canonical name, "40 CFR 52.99" or "40 CFR part 77". */
	target: string;
	title: number;
	part: string;
	section: string | null;
	/** "missing" when the number is not in the rulebook; "reserved" when it is an empty placeholder. */
	state: "missing" | "reserved";
	/** The reference exactly as written. */
	text: string;
	offset: number;
}

type SectionRef = Pick<Section, "title" | "part" | "section" | "reserved" | "type">;
type PartRef = { title: number; part: string; reserved: boolean };

/** "3175" for section 3175.30, which can sit in a part with another number. */
const prefix = (section: string) => section.slice(0, Math.max(0, section.indexOf(".")));

const tidy = (s: string) => s.replace(/[‑–—]/g, "-").replace(/\s+/g, "");
/** Lookup key: the CFR never distinguishes two numbers by letter case alone. */
const clean = (s: string) => tidy(s).toLowerCase();

export function buildIndex(sections: Iterable<SectionRef>, parts: Iterable<PartRef>): RulebookIndex {
	const index: RulebookIndex = { sections: new Map(), parts: new Map() };
	const inTitle = <V>(m: Map<number, Map<string, V>>, title: number) => {
		let t = m.get(title);
		if (!t) m.set(title, (t = new Map()));
		return t;
	};
	for (const p of parts) {
		const t = inTitle(index.parts, p.title);
		const key = clean(p.part);
		t.set(key, (t.get(key) ?? false) || !p.reserved);
	}
	for (const s of sections) {
		if (s.type !== "SECTION") continue;
		const t = inTitle(index.sections, s.title);
		const part = prefix(clean(s.section)) || clean(s.part);
		if (!t.has(part)) t.set(part, new Map());
		const known = t.get(part)!;
		// The same number can appear twice when two versions run side by side; live wins.
		known.set(clean(s.section), (known.get(clean(s.section)) ?? false) || !s.reserved);
	}
	return index;
}

/** A hyphenated tail belongs to the number ("1.401(a)(9)-4", "301-10.1") unless it starts another full number ("20.1-20.9"). */
const SECTION_NUMBER = "\\d+[a-zA-Z]{0,2}(?:-\\d+)?\\.\\d\\w*(?:\\([a-zA-Z0-9]{1,5}\\))*(?:[-–]\\d+[A-Za-z]{0,2}(?![\\w]*\\.\\d))*(?:\\([a-zA-Z0-9]{1,5}\\))*";
const PART_NUMBER = "\\d+[a-zA-Z]{0,2}(?:-\\d+)*";
const LIST = (item: string) => `${item}(?:(?:\\s*,\\s*(?:and\\s+|or\\s+)?|\\s+(?:and|or|through|to)\\s+|\\s*[-–—]\\s*)(?:§+\\s*)?${item})*`;

const CITED_SECTIONS = new RegExp(`(?:\\b(\\d{1,2})\\s+CFR\\s+(?:§+\\s*)?|§+\\s*)(${LIST(SECTION_NUMBER)})`, "g");
const CITED_PARTS = new RegExp(`\\b(?:(\\d{1,2})\\s+CFR\\s+[Pp]arts?|[Pp]arts?)\\s+(${LIST(PART_NUMBER)})(?![\\w.])(\\s+of\\s+(?:this\\s+(?:chapter|title|subchapter)|title\\s+(\\d{1,2})))?`, "g");

/** The words around a reference say it points at an older text, or at something outside the CFR. */
const HISTORIC_BEFORE = /\b(?:former(?:ly)?|previous(?:ly)?|then|superseded|old|contained in|predecessor)\b[^.;]{0,40}$/i;
const HISTORIC_AFTER = /^[^.;]{0,60}?\b(?:as (?:in effect|it existed|they existed|revised|amended|contained|published|promulgated|codified)|in effect (?:on|as of|prior|before|immediately)|(?:edition|ed\.)|revised as of|(?:was|were|has been|have been) (?:removed|redesignated|rescinded|revoked|withdrawn|superseded)|removed|redesignated|(?:19|20)\d\d\))/i;
const FOREIGN_AFTER = /^\s*(?:\([^)]*\)\s*)*,?\s*of\s+(?!this\b|the? ?(?:part|chapter|subpart|title)\b|title\s+\d|part\s+\d|\d+\s+CFR)/i;

function lookup(index: RulebookIndex, title: number, raw: string): { state: "live" | "reserved" | "missing" | "unknown"; section: string; part: string } {
	const number = tidy(raw);
	const part = prefix(clean(raw));
	const byPart = index.sections.get(title);
	const parts = index.parts.get(title);
	// Longest form first: "1.401(k)-1(a)" may be section 1.401(k)-1 with a paragraph.
	const forms: string[] = [];
	for (let s = number; ; ) {
		forms.push(s);
		const cut = s.replace(/\([^()]*\)$/, "");
		if (cut === s) break;
		s = cut;
	}
	const section = forms.at(-1)!;
	if (!byPart || !parts) return { state: "unknown", section, part };
	const known = byPart.get(part);
	if (!known) return { state: parts.get(part) ? "unknown" : parts.has(part) ? "reserved" : "missing", section, part };
	for (const f of forms) {
		const live = known.get(f.toLowerCase());
		if (live !== undefined) return { state: live ? "live" : "reserved", section: f, part };
	}
	for (const [key, live] of known) {
		const range = /^(.+?\.)(\d+)-(?:.+?\.)?(\d+)$/.exec(key);
		const n = /^(.+?\.)(\d+)$/.exec(section.toLowerCase());
		if (range && n && range[1] === n[1] && +n[2] >= +range[2] && +n[2] <= +range[3]) return { state: live ? "live" : "reserved", section, part };
	}
	return { state: "missing", section, part };
}

/** Lists references in `text` whose target is missing from, or reserved in, the indexed rulebook. */
export function findDeadReferences(text: string, here: { title: number; part: string }, index: RulebookIndex): DeadReference[] {
	const out: DeadReference[] = [];
	const add = (ref: DeadReference) => { if (!out.some((o) => o.target === ref.target)) out.push(ref); };
	const historic = (from: number, to: number) =>
		HISTORIC_BEFORE.test(text.slice(0, from)) || HISTORIC_AFTER.test(text.slice(to)) || /^\s*\((?:19|20)\d\d\)/.test(text.slice(to));

	for (const m of text.matchAll(CITED_SECTIONS)) {
		const end = m.index + m[0].length;
		if (historic(m.index, end) || FOREIGN_AFTER.test(text.slice(end))) continue;
		const title = m[1] ? Number(m[1]) : here.title;
		for (const n of m[2].matchAll(new RegExp(SECTION_NUMBER, "g"))) {
			const { state, section, part } = lookup(index, title, n[0]);
			if (state === "missing" || state === "reserved") {
				add({ target: `${title} CFR ${section}`, title, part, section, state, text: n[0], offset: m.index + m[0].indexOf(m[2]) + n.index });
			}
		}
	}
	for (const m of text.matchAll(CITED_PARTS)) {
		const end = m.index + m[0].length;
		const local = m[3] !== undefined;
		if (!m[1] && !local) continue;
		if (historic(m.index, end)) continue;
		const title = m[1] ? Number(m[1]) : m[4] ? Number(m[4]) : here.title;
		const known = index.parts.get(title);
		if (!known) continue;
		for (const n of m[2].matchAll(new RegExp(PART_NUMBER, "g"))) {
			const written = clean(n[0]);
			const ends = written.split("-");
			// "52-61" names two parts when no single part carries that hyphenated number.
			const named = known.has(written) || ends.length !== 2 || +ends[1] <= +ends[0] ? [written] : ends;
			for (const part of named) if (!known.get(part)) add({ target: `${title} CFR part ${part}`, title, part, section: null, state: known.has(part) ? "reserved" : "missing", text: m[0], offset: m.index });
		}
	}
	return out;
}
