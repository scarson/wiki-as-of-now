// ABOUTME: Finds cross-references to CFR sections or parts that are not in the rulebook as it stands.
// ABOUTME: Works only from an index of the full CFR; a title missing from the index is never judged.
import type { Section } from "./parse.ts";
import { splitSentences } from "./sentences.ts";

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
	/** Set when the passage names a run of sections, all of them gone. */
	range?: true;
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
/** Not the title number of a further citation: "part 180 and 2 CFR part 1400". */
const PART_NUMBER = "\\d+(?!\\d|\\s+(?:CFR|U\\.?\\s?S\\.?))[a-zA-Z]{0,2}(?:-\\d+)*";
const LIST = (item: string) => `${item}(?:(?:\\s*,\\s*(?:and\\s+|or\\s+)?|\\s+(?:and|or|through|to)\\s+|\\s*[-–—]\\s*)(?:§+\\s*)?${item})*`;

const CITED_SECTIONS = new RegExp(`(?:\\b(\\d{1,2})\\s+CFR\\s+(?:§+\\s*)?|§+\\s*)(${LIST(SECTION_NUMBER)})`, "g");
const CITED_PARTS = new RegExp(`\\b(?:(\\d{1,2})\\s+CFR\\s+[Pp]arts?|[Pp]arts?)\\s+(${LIST(PART_NUMBER)})(?!\\w|\\.\\d|\\s*[-–—]\\s*\\d)(\\s+of\\s+(?:this\\s+(?:chapter|title|subchapter)|title\\s+(\\d{1,2})))?`, "g");

/** The words around a reference say it points at an older text, or at something outside the CFR. */
const HISTORIC_BEFORE = /\b(?:former(?:ly)?|previous(?:ly)?|then|superseded|old|contained in|(?:was|were) published|predecessor)\b[^.;]{0,40}$/i;
const HISTORIC_AFTER = /^[^.;]{0,60}?\b(?:as (?:of [A-Z][a-z]+ \d{1,2}, \d{4}|in effect|it existed|they existed|revised|amended|contained|published|promulgated|codified)|(?:then )?in effect (?:on|as of|prior|before|immediately)|(?:as )?then in effect|(?:contained|published) in|(?:edition|ed\.)|revised as of|(?:was|were|has been|have been|is|are) (?:removed|redesignated|rescinded|revoked|withdrawn|superseded)|removed|redesignated|(?:19|20)\d\d\))/i;
const FOREIGN_AFTER = /^\s*(?:\([^)]*\)\s*)*,?\s*of\s+(?!this\b|the? ?(?:part|chapter|subpart|title)\b|title\s+\d|part\s+\d|\d+\s+CFR)/i;

/** The sentence uses the number to name a past choice, a source or itself. */
const NAMES_ITSELF_OR_PAST = /\b(?:elections? (?:made )?under|filed under|is applying|which implements|provisions? of this|and not(?: under)?)\s+$/i;
/** Names a rule only to put it aside: the sentence works whether or not that rule is still there. */
const PUT_ASIDE = /\b(?:in lieu of|instead of|rather than|without regard to|notwithstanding|neither|nor)\b[^.;:]{0,70}$/i;
/** "(or § 1.2T, as applicable)": the older text is offered beside the current one. */
const WHERE_IT_FITS = /^[^.;]{0,40}?\bfor (?:model years? )?(?:19|20)\d\d and earlier\b|^[^.;]{0,40}?\bas (?:applicable|appropriate)\b|^[^.;]{0,120}?\bor (?:any |its |a |the )?(?:successor|subsequent)\b/;
/** The paragraph sends the reader to a dated edition. */
const OLD_EDITION = /\bas it appeared in the [^.;]{0,30}\bedition\b|\bas contained in \d+ CFR\b[^.;]{0,40}\brevised as of\b/;
/** The environmental-review rules in title 40 are often cited by bare number from other titles. */
const NEPA = /\bNEPA\b|\bCouncil on Environmental Quality\b/;

/** Record-keeping, source notes, reproduced captions and worked cases mention a number without sending the reader there. */
const MENTION_ONLY = /\bPaperwork Reduction Act\b|\bOMB (?:control|approval|\d{4}-\d{4})|\bcontrol numbers?\b|\bIBR approved\b|\b\d+ FR \d+|\bInternal Revenue Code of 1939\b|^§+\s*[\d.]+\w*\s+[A-Z][^.]*\.?$|\bthe same facts\b|\[Reserved\]|\b(?:is|are|became) effective (?:on )?[A-Z][a-z]+ \d{1,2}, \d{4}/;
const EXAMPLE_PASSAGE = /^(?:\([^)\s]{1,5}\)\s*)*(?:Examples?|Illustrations?)\b/;
const RANGE_JOIN = /^\s*(?:through|to|[-–—])\s*(?:§+\s*)?$/;

/** Splits "1, 3 through 7" into items, keeping both ends of a range together. */
function listItems(list: string, item: string): { text: string; index: number }[][] {
	const groups: { text: string; index: number }[][] = [];
	let end = -1;
	for (const n of list.matchAll(new RegExp(item, "g"))) {
		if (end >= 0 && RANGE_JOIN.test(list.slice(end, n.index))) groups.at(-1)!.push({ text: n[0], index: n.index });
		else groups.push([{ text: n[0], index: n.index }]);
		end = n.index + n[0].length;
	}
	return groups;
}

/** True when the two numbers have the same length and differ in one digit. */
const oneDigitApart = (a: string, b: string) => a.length === b.length && [...a].filter((c, i) => c !== b[i]).length === 1;

const tail = (section: string) => Number(/\.(\d+)/.exec(section)?.[1] ?? NaN);

/** A range leads nowhere only when both ends and everything between them are gone. */
function rangeIsDead(index: RulebookIndex, title: number, ends: { state: string; section: string; part: string }[]): boolean {
	if (ends.some((e) => e.state !== "missing" && e.state !== "reserved")) return false;
	if (ends[0].part !== ends[1].part) return false;
	const known = index.sections.get(title)?.get(ends[0].part) ?? new Map<string, boolean>();
	return ![...known].some(([key, live]) => live && tail(key) >= tail(ends[0].section) && tail(key) <= tail(ends[1].section));
}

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

/** "under § 170.314 or § 170.315": the sentence still works through the section that is there. */
function offersLive(index: RulebookIndex, title: number, list: string, text: string, start: number, end: number): boolean {
	const live = (n: string) => lookup(index, title, n).state === "live";
	if (/\bor\b/.test(list) && [...list.matchAll(new RegExp(SECTION_NUMBER, "g"))].some((n) => live(n[0]))) return true;
	const next = new RegExp(`^\\s+or\\s+§+\\s*(${SECTION_NUMBER})`).exec(text.slice(end));
	const previous = new RegExp(`(${SECTION_NUMBER})\\s+or\\s+$`).exec(text.slice(0, start));
	return (next !== null && live(next[1])) || (previous !== null && live(previous[1]));
}

/** Lists references in `text` whose target is missing from, or reserved in, the indexed rulebook. */
export function findDeadReferences(text: string, here: { title: number; part: string; type?: Section["type"] }, index: RulebookIndex): DeadReference[] {
	const out: DeadReference[] = [];
	if (EXAMPLE_PASSAGE.test(text) || OLD_EDITION.test(text)) return out;
	/** Named elsewhere in the paragraph as an older text: "§ 1.2T as contained in TD 9564". */
	const olderText = new Set([...text.matchAll(new RegExp(`(${SECTION_NUMBER})\\s*,?\\s+\\(?(?:as (?:contained|published|in effect)|revised as of)`, "g"))].map((m) => m[1].replace(/(?:\([^()]*\))+$/, "")));
	const reprint = (ref: DeadReference) => here.type === "APPENDIX" && ref.title === here.title && ref.part === here.part;
	const add = (ref: DeadReference) => { if (!reprint(ref) && !olderText.has(ref.text.replace(/(?:\([^()]*\))+$/, "")) && !out.some((o) => o.target === ref.target)) out.push(ref); };
	const sentences = splitSentences(text);
	const mentionOnly = (at: number) => {
		const s = sentences.findLast((s) => s.offset <= at);
		return s !== undefined && MENTION_ONLY.test(s.text);
	};
	const historic = (from: number, to: number) =>
		HISTORIC_BEFORE.test(text.slice(0, from)) || NAMES_ITSELF_OR_PAST.test(text.slice(0, from)) || PUT_ASIDE.test(text.slice(0, from)) || WHERE_IT_FITS.test(text.slice(to)) || HISTORIC_AFTER.test(text.slice(to)) || /^\s*\((?:19|20)\d\d\)/.test(text.slice(to));

	for (const m of text.matchAll(CITED_SECTIONS)) {
		const end = m.index + m[0].length;
		if (mentionOnly(m.index) || historic(m.index, end) || FOREIGN_AFTER.test(text.slice(end))) continue;
		const title = m[1] ? Number(m[1]) : here.title;
		const groups = listItems(m[2], SECTION_NUMBER);
		// A run of ten or more numbers is an inventory, not a pointer.
		if (groups.length >= 10) continue;
		for (const group of groups) {
			if (/^,?\s*et seq/.test(text.slice(end))) continue;
			const found = group.map((n) => ({ ...n, ...lookup(index, title, n.text) }));
			if (found.length > 1 && !rangeIsDead(index, title, found)) continue;
			const [first, last] = [found[0], found.at(-1)!];
			if (found.length > 1) {
				add({ target: `${title} CFR ${first.section}`, title, part: first.part, section: first.section, state: first.state as "missing" | "reserved", range: true, text: m[2].slice(first.index, last.index + last.text.length), offset: m.index + m[0].indexOf(m[2]) + first.index });
				continue;
			}
			for (const { state, section, part, text: written, index: at } of found) {
				if (part !== here.part && !m[1]) {
					if (/^\s*(?:\([^)]*\)\s*)*of this (?:sub)?part\b/.test(text.slice(end))) continue;
					if (/^150\d$/.test(part) && title !== 40 && NEPA.test(text)) continue;
					const intended = `${here.part}${section.slice(part.length)}`;
					if (oneDigitApart(part, here.part) && index.sections.get(title)?.get(here.part)?.get(intended.toLowerCase())) continue;
				}
				if (here.type === "APPENDIX" && !m[1] && part !== here.part && !index.sections.get(title)?.has(part)) continue;
				if (/\bexcept(?: for)?\s+$/.test(text.slice(0, m.index)) && groups.some((g) => lookup(index, title, g[0].text).state === "live")) continue;
				if (offersLive(index, title, m[2], text, m.index, end)) continue;
				if (state === "missing" || state === "reserved") {
					add({ target: `${title} CFR ${section}`, title, part, section, state, text: written, offset: m.index + m[0].indexOf(m[2]) + at });
				}
			}
		}
	}
	for (const m of text.matchAll(CITED_PARTS)) {
		const end = m.index + m[0].length;
		const local = m[3] !== undefined;
		if (!m[1] && !local) continue;
		if (mentionOnly(m.index) || historic(m.index, end)) continue;
		// "45 CFR part 81—… under part 80 of this title" is the name of a rule in the other title.
		if (local && /\b\d+ CFR part \w+\s*[—–-][^.;]*$/.test(text.slice(0, m.index))) continue;
		const title = m[1] ? Number(m[1]) : m[4] ? Number(m[4]) : here.title;
		const known = index.parts.get(title);
		if (!known) continue;
		const groups = listItems(m[2], PART_NUMBER);
		// A long list of parts sets the reach of a rule that still works through the others.
		if (groups.length >= 4 || /\bthis part or\s+$/.test(text.slice(0, m.index))) continue;
		for (const group of groups) {
			const named = group.flatMap((n) => {
				const written = clean(n.text);
				const ends = written.split("-");
				// "52-61" names two parts when no single part carries that hyphenated number.
				return known.has(written) || ends.length !== 2 || +ends[1] <= +ends[0] ? [written] : ends;
			});
			if (named.length > 1 && [...known].some(([part, live]) => live && parseInt(part) >= parseInt(named[0]) && parseInt(part) <= parseInt(named.at(-1)!))) continue;
			for (const part of named) if (!known.get(part)) add({ target: `${title} CFR part ${part}`, title, part, section: null, state: known.has(part) ? "reserved" : "missing", text: m[0], offset: m.index });
		}
	}
	return out;
}
