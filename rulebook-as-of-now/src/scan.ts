// ABOUTME: Runs every check over parsed CFR sections and produces located findings.
// ABOUTME: Pure: callers supply the parsed titles, the index and the as-of date.
import { detectText, type FindingKind } from "./detect.ts";
import type { EndedFinding } from "./ended.ts";
import type { Section } from "./parse.ts";
import { findDeadReferences, type RulebookIndex } from "./references.ts";

export interface LocatedFinding {
	kind: FindingKind | "reference" | "ended";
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
	/** For ended agencies and programs, the official document that states the end. */
	proofTitle?: string;
	proofUrl?: string;
}

/** Somewhere in the section the same number is cited "as contained in" an older edition, so every mention means that edition. */
export function citesOldEdition(s: Pick<Section, "passages">, number: string): boolean {
	const bare = number.replace(/(?:\([^()]*\))+$/, "");
	return s.passages.some((p) => {
		for (let at = p.text.indexOf(bare); at >= 0; at = p.text.indexOf(bare, at + 1)) {
			if (/^(?:\([^()\s]{1,5}\))*,?\s+\(?(?:as (?:contained|published|in effect)|revised as of)\b/.test(p.text.slice(at + bare.length))) return true;
		}
		return false;
	});
}

export function scanSection(s: Section, asOf: string, index: RulebookIndex | null, ended?: (text: string, asOf: string) => EndedFinding[]): LocatedFinding[] {
	const out: LocatedFinding[] = [];
	const history = s.history || s.partSource;
	const base = { title: s.title, chapter: s.chapter, part: s.part, section: s.section, type: s.type, heading: s.heading, history };
	// A table of contents repeats captions, which are judged where they stand; illustrations tell made-up stories.
	const contents = /\b(?:table of contents|outline of|illustrations?)\b/i.test(s.heading);
	for (const p of s.passages) {
		const place = { ...base, label: p.label, passage: p.index, context: p.context };
		if (!p.example && !contents) for (const f of detectText(p.text, asOf, p.context)) {
			// Official commentary explains rules with worked cases, so only its stated periods are listed.
			if (/^Supplement I\b/.test(s.section) && (f.kind === "deadline" || f.kind === "promise")) continue;
			out.push({ ...place, kind: f.kind, date: f.date, trigger: f.dateText, quote: f.sentence, why: f.why });
		}
		if (!p.example && !contents) for (const e of ended?.(p.text, asOf) ?? []) {
			out.push({ ...place, kind: "ended", date: e.date, trigger: e.trigger, target: e.name, quote: e.sentence, why: `The passage relies on something that has ended. ${e.what}`, proofTitle: e.proofTitle, proofUrl: e.proofUrl });
		}
		if (!index || p.example) continue;
		for (const r of findDeadReferences(p.text, s, index)) {
			if (r.section && citesOldEdition(s, r.text)) continue;
			out.push({
				...place, kind: "reference", date: "", trigger: r.text, target: r.target, targetState: r.state, quote: p.text,
				why: r.range ? `The passage points to the run of sections ${r.text}, and none of them is in the current CFR.` : r.state === "reserved"
					? `The passage points to ${r.target}, which is now an empty, reserved number.`
					: `The passage points to ${r.target}, which is not in the current CFR.`,
			});
		}
	}
	return out;
}
