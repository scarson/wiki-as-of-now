// ABOUTME: Reads final rules for the CFR text an agency says it removed as obsolete, and checks that the text is gone.
// ABOUTME: Used only to measure the list against what agencies later did; it plays no part in making the list.
import { splitSentences } from "./sentences.ts";

export interface NamedRemoval {
	section: string;
	/** Paragraph designators, "(b)(2)", or empty for the whole section. */
	label: string;
	/** The agency's own sentence saying so. */
	sentence: string;
}

/** The agency's reason: the text has run out. */
const RAN_OUT =
	/\b(?:obsolete|expired|outdated|out[- ]of[- ]date|moot|sunset(?:ted)?|no longer (?:applicable|necessary|in effect|effective|relevant|needed|applies|apply|exists?|in existence|in use|used)|(?:date|dates|deadline|deadlines|period|periods|time) (?:has|have) (?:already |long )?(?:passed|expired|ended|elapsed))\b/i;
const TAKES_OUT = /\b(?:remov(?:e|es|ed|ing|al)|delet(?:e|es|ed|ing|ion)|eliminat(?:e|es|ed|ing)|strik(?:e|es|ing)|rescind(?:s|ed|ing)?|rescission|repeal(?:s|ed|ing)?|withdraw(?:s|ing)?|withdrawn)\b/i;
const SOMEONE_ELSE = /\b(?:commenters?|respondents?|petitioners?|comments? (?:received|suggested|recommended))\b/i;
const DECLINES = /\b(?:not|decline(?:s|d)? to|instead of|rather than) (?:be(?:ing)? )?(?:\w+ )?(?:remov|delet|eliminat|strik|rescind|repeal|withdraw)/i;

const SECTION = /(?<![\d.])(\d{1,4}[a-z]?\.\d+[A-Za-z]?(?:-\d+[A-Za-z]?)*)((?:\([A-Za-z0-9]{1,5}\))*)/g;
const SECTION_LEAD = /(?:§+|\bsecs?\.|\bsections?)\s*$/i;
const PARAGRAPHS = /\bparagraphs?\s+((?:\([A-Za-z0-9]{1,5}\))+(?:(?:\s*,\s*(?:and\s+)?|\s+and\s+)(?:\([A-Za-z0-9]{1,5}\))+)*)/gi;

/** Sections named in a sentence: "§ 1.2(b)", "Sections 1.2, 1.3, and 1.4". */
function sections(sentence: string): { section: string; label: string }[] {
	const out: { section: string; label: string }[] = [];
	let end = -1;
	for (const m of sentence.matchAll(SECTION)) {
		const before = sentence.slice(0, m.index);
		const joined = end >= 0 && /^(?:\s*,\s*(?:and\s+)?|\s+and\s+)(?:§+\s*|secs?\.\s*)?$/i.test(sentence.slice(end, m.index));
		if (!SECTION_LEAD.test(before) && !joined) continue;
		end = m.index + m[0].length;
		out.push({ section: m[1], label: m[2] });
	}
	return out;
}

/** Sentences within reach of a "has run out" phrase; rules run to millions of characters and few of them matter. */
function nearbySentences(text: string): { text: string }[] {
	const REACH = 3000;
	const spans: [number, number][] = [];
	for (const m of text.matchAll(new RegExp(RAN_OUT, "gi"))) {
		const last = spans.at(-1);
		if (last && m.index - REACH <= last[1]) last[1] = m.index + REACH;
		else spans.push([Math.max(0, m.index - REACH), m.index + REACH]);
	}
	return spans.flatMap(([from, to]) => splitSentences(text.slice(from, to)));
}

/** Longer runs are tables, not something an agency said. */
const LONGEST_SENTENCE = 3000;

/** What one final rule's own words say it takes out of the CFR because the text has run out. */
export function namedRemovals(text: string): NamedRemoval[] {
	const out: NamedRemoval[] = [];
	let previous: { section: string; label: string }[] = [];
	for (const { text: sentence } of nearbySentences(text.replace(/\s+/g, " "))) {
		if (sentence.length > LONGEST_SENTENCE) continue;
		const own = sections(sentence);
		if (RAN_OUT.test(sentence) && TAKES_OUT.test(sentence) && !SOMEONE_ELSE.test(sentence) && !DECLINES.test(sentence)) {
			const labels = [...sentence.matchAll(PARAGRAPHS)].flatMap((m) => m[1].match(/(?:\([A-Za-z0-9]{1,5}\))+/g) ?? []);
			const targets = own.length > 0 ? own : labels.length > 0 && previous.length === 1 ? previous : [];
			for (const t of targets) {
				if (t.label || labels.length === 0) out.push({ ...t, sentence });
				else for (const label of labels) out.push({ section: t.section, label, sentence });
			}
		}
		if (own.length > 0) previous = own;
	}
	const seen = new Set<string>();
	return out.filter((r) => !seen.has(r.section + r.label) && seen.add(r.section + r.label));
}

const words = (t: string) => t.toLowerCase().replace(/^(?:\([a-z0-9]{1,5}\)\s*)+/, "").match(/[a-z0-9]+/g) ?? [];

const SAME = 0.6;

/** Prepares the passages of a later copy; the result says whether a passage has no near-match among them. */
export function goneFrom(later: string[]): (passage: string) => boolean {
	const texts = later.map((t) => new Set(words(t)));
	const holders = new Map<string, number[]>();
	texts.forEach((t, i) => { for (const w of t) { const h = holders.get(w); if (h) h.push(i); else holders.set(w, [i]); } });
	return (passage) => {
		const mine = [...new Set(words(passage))].sort((a, b) => (holders.get(a)?.length ?? 0) - (holders.get(b)?.length ?? 0));
		// A near-match shares at least 60% of these words, so it must hold one of the rarest 40%.
		const candidates = new Set(mine.slice(0, Math.floor(mine.length * (1 - SAME)) + 1).flatMap((w) => holders.get(w) ?? []));
		for (const i of candidates) {
			let shared = 0;
			for (const w of mine) if (texts[i].has(w)) shared++;
			if (shared / (mine.length + texts[i].size - shared) >= SAME) return false;
		}
		return true;
	};
}
