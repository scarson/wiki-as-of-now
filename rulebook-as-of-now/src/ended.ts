// ABOUTME: Finds passages that still give work to an abolished agency, or set rules for a program that has ended.
// ABOUTME: Works from data/ended.json, where every row carries an official document that states the end.
import { splitSentences } from "./sentences.ts";

export interface Ended {
	type: "agency" | "program";
	name: string;
	aliases: string[];
	/** Day it stopped existing, or stopped going by that name. */
	ended: string;
	/** One plain sentence saying what happened. */
	what: string;
	proofTitle: string;
	proofUrl: string;
	/** The words of the proof that state the end. */
	quote: string;
}

export interface EndedFinding { name: string; date: string; trigger: string; sentence: string; offset: number; what: string; proofTitle: string; proofUrl: string }

/** The sentence speaks of the past, of a successor, or of rules frozen at an earlier day. */
const LOOKS_BACK =
	/\b(?:former(?:ly)?|predecessors?|successors?|abolish\w*|transferred|redesignated|renamed|now (?:the|known)|previous(?:ly)?|was|were|had|in effect|in existence|prior to|(?:issued|published|promulgated|adopted|granted|approved|prescribed) by|issued pursuant|derived from|without regard to|shall not be|repealed|expired|terminated|no longer)\b/i;
const MODAL = /\b(?:must|shall|may|will|should|is authorized|are authorized|is required|are required)\b/;
const OFFICER = "(?:(?:[A-Z][\\w.]+|of|the|and|for),?\\s+){0,7}";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Prepares the table once; the result scans one paragraph. */
export function endedMatcher(table: Ended[]): (text: string, asOf: string) => EndedFinding[] {
	const rows = table.map((row) => {
		const name = `(?<![\\w-])(?:${[row.name, ...row.aliases].sort((a, b) => b.length - a.length).map(escape).join("|")})(?![\\w-])`;
		return {
			row, name: new RegExp(name),
			acts: new RegExp(`${name}(?:\\s*\\([^)]*\\))?\\s+(?:shall|will|must|may|is (?:hereby )?authorized|determines|requires|approves)\\b`),
			receives: new RegExp(`\\b(?:must|shall|may|will|should)\\b[^.;]{0,220}\\b(?:to|with|by|from|notify)\\s+${OFFICER}${name}(?!\\s+(?:orders?|regulations?|rules?|standards?|Act|Form|forms?))`),
		};
	});
	return (text, asOf) => {
		const out: EndedFinding[] = [];
		const present = rows.filter((r) => r.row.ended < asOf && r.name.test(text));
		if (present.length === 0) return out;
		for (const s of splitSentences(text)) {
			if (LOOKS_BACK.test(s.text)) continue;
			for (const { row, name, acts, receives } of present) {
				const hit = name.exec(s.text);
				if (!hit || out.some((o) => o.name === row.name)) continue;
				// One of several named bodies: the sentence still works through the others.
				if (/\b(?:or|and)\s+(?:(?:by|from|to|with)\s+)?(?:the\s+)?(?:[A-Z][a-z]+,?\s+(?:of\s+)?(?:the\s+)?){0,2}$/.test(s.text.slice(0, hit.index)) || /^,\s+(?:or|and)\s+(?:the\s+)?[A-Z]/.test(s.text.slice(hit.index + hit[0].length)) || (row.type === "program" && /^\s+(?:or|and)\s+(?:the\s+)?[A-Z]/.test(s.text.slice(hit.index + hit[0].length)))) continue;
				if (row.type === "agency" ? !acts.test(s.text) && !receives.test(s.text) : !MODAL.test(s.text)) continue;
				out.push({ name: row.name, date: row.ended, trigger: hit[0], sentence: s.text, offset: s.offset, what: row.what, proofTitle: row.proofTitle, proofUrl: row.proofUrl });
			}
		}
		return out;
	};
}
