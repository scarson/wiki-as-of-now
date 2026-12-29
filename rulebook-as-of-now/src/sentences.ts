// ABOUTME: Splits regulation paragraphs into sentences, aware of legal abbreviations and citations.
// ABOUTME: Returns offsets so every finding can point back to exact source text.

export interface Sentence { text: string; offset: number }

/** Words whose trailing period does not end a sentence. */
const ABBREVIATION =
	/(?:\b(?:U\.S|U\.S\.C|C\.F\.R|Fed|Reg|Sec|sec|secs|Pub|Stat|No|Nos|no|nos|Inc|Co|Corp|Ltd|Dr|Mr|Mrs|Ms|St|et al|e\.g|i\.e|etc|vs|v|cf|approx|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec|Art|art|Ch|ch|par|pars|Pt|pt|Vol|vol|Ed|ed|Rev|rev|Fig|fig|a\.m|p\.m|D\.C|Ex|Dept|Gen|Hon|Bldg|Rm|Ave|Blvd|Wash|App|Supp|seq|Exec|Ord|Am|Assoc|Bros|Bur|L)|\b[A-Z])$/;

/** Longer than any abbreviation, so only the last word is examined. */
const LONGEST = 16;

export function splitSentences(text: string): Sentence[] {
	const out: Sentence[] = [];
	let from = 0;
	const push = (to: number) => {
		const raw = text.slice(from, to);
		const lead = raw.length - raw.trimStart().length;
		const trimmed = raw.trim();
		if (trimmed) out.push({ text: trimmed, offset: from + lead });
		from = to;
	};
	const boundary = /[.?!][)”"’]*\s+(?=[A-Z(“"\d])/g;
	let m: RegExpExecArray | null;
	while ((m = boundary.exec(text)) !== null) {
		if (m[0][0] === "." && ABBREVIATION.test(text.slice(Math.max(from, m.index - LONGEST), m.index))) continue;
		push(m.index + m[0].length);
	}
	push(text.length);
	return out;
}
