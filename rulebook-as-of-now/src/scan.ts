// ABOUTME: Runs every check over parsed CFR sections and produces located findings.
// ABOUTME: Pure: callers supply the parsed titles, the index and the as-of date.
import { detectText, type FindingKind } from "./detect.ts";
import type { Section } from "./parse.ts";
import { findDeadReferences, type RulebookIndex } from "./references.ts";

export interface LocatedFinding {
	kind: FindingKind | "reference";
	title: number;
	chapter: string;
	part: string;
	section: string;
	type: Section["type"];
	heading: string;
	label: string;
	passage: number;
	/** Day the date passed; for references, empty until the removal date is looked up. */
	date: string;
	/** The date, period or reference exactly as written. */
	trigger: string;
	/** For references, the canonical target. */
	target?: string;
	targetState?: "missing" | "reserved";
	/** The passage's sentence that carries the trigger. */
	quote: string;
	why: string;
	context: string[];
	history: string;
}

export function scanSection(s: Section, asOf: string, index: RulebookIndex | null): LocatedFinding[] {
	const out: LocatedFinding[] = [];
	const history = s.history || s.partSource;
	const base = { title: s.title, chapter: s.chapter, part: s.part, section: s.section, type: s.type, heading: s.heading, history };
	// A table of contents repeats captions; the captioned text is judged where it stands.
	const contents = /\b(?:table of contents|outline of)\b/i.test(s.heading);
	for (const p of s.passages) {
		const place = { ...base, label: p.label, passage: p.index, context: p.context };
		if (!p.example && !contents) for (const f of detectText(p.text, asOf, p.context)) {
			// Official commentary explains rules with worked cases, so only its stated periods are listed.
			if (/^Supplement I\b/.test(s.section) && (f.kind === "deadline" || f.kind === "promise")) continue;
			out.push({ ...place, kind: f.kind, date: f.date, trigger: f.dateText, quote: f.sentence, why: f.why });
		}
		if (!index || p.example) continue;
		for (const r of findDeadReferences(p.text, s, index)) {
			out.push({
				...place, kind: "reference", date: "", trigger: r.text, target: r.target, targetState: r.state, quote: p.text,
				why: r.state === "reserved"
					? `The passage points to ${r.target}, which is now an empty, reserved number.`
					: `The passage points to ${r.target}, which is not in the current CFR.`,
			});
		}
	}
	return out;
}
