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
	/\b(?:former(?:ly)?|predecessors?|successors?|abolish\w*|transferred|redesignated|renamed|now (?:the|known)|previous(?:ly)?|was|were|had|in effect|in existence|prior to\b(?=[^.;]{0,25}\b\d{4})|(?:issued|published|promulgated|adopted|granted|approved|prescribed) by|issued pursuant|derived from|without regard to|shall not be|repealed|expired|terminated|no longer)\b/i;
/** Gives the text or the program its title and asks nothing of anyone. */
const NAMES_ONLY = /\b(?:may be cited as|(?:is|be) (?:described|known|referred to) as)\b/i;
/** The name dates another law: "the Rehabilitation Act, as amended by the …". */
const AMENDS_ANOTHER = /\bas amended by (?:the )?$/i;
/** The list goes on to other bodies or programs, so the sentence works without this one. */
const AMONG_OTHERS = /^,?\s+(?:and|or)\s+(?:\w+ )?(?:any )?other\b/i;
/** The same, where the other item is a rule, a preposition phrase or a proper name: "for NAFTA transactions or § 182.2 for USMCA". */
const NEXT_IN_LIST = /^(?:,? title [IVX]+)?(?:,? \w+)?(?:,?\s+(?:and|or)\s+(?:§|with\b|within\b|under\b|potential\b|other\b)|,\s+the\s+[A-Z])/;
/** "… and any JTPA assessment" */
const LAST_IN_LIST = /\b(?:and|or)\s+any\s+$/;
/** What was built or bought with the money stays bound after the program ends. */
/** The ended body is only where something came from. */
const TAKEN_FROM = /\b(?:acquired|purchased|obtained|transferred|assumed) (?:by|from) (?:the )?$/i;
/** Named beside others: "FHA, FmHA or VA", "the United States, a NAFTA country, or a WTO member". */
const NAMED_BEFORE = /(?:[A-Z][\w.]*|\))(?: [a-z]+)?,\s+(?:the |an? )?$/;
const NAMED_AFTER = /^(?: country)?(?:,(?:\s+[\w\s]{2,50},){0,3})?\s+(?:or|and)\s+(?:the |an? )?[A-Z]/;
/** One instance of a wider class. */
const INSTANCE = /\bsuch as (?:the )?$/i;
/** A document's title, or a unit of another department that shares the name. */
const OTHER_THING = /^(?:\s+(?:Instructions?|Circulars?|Handbook)\b|['’]s\b[^.;]{0,60}\bCircular\b|\s+of the Department\b)/;
const OUTLASTS = /\bsubsequent transfer|\bperiod during which the property\b/i;
const MODAL = /\b(?:must|shall|may|will|should|is authorized|are authorized|is required|are required)\b/;
const OFFICER = "(?:(?:the\\s+)?(?:(?:appropriate|local|nearest|county|State|regional|field|area|district)\\s+){1,3}offices?\\s+of\\s+)?(?:(?:[A-Z][\\w.]+|of|the|and|for),?\\s+){0,7}";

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
			if (LOOKS_BACK.test(s.text) || NAMES_ONLY.test(s.text) || OUTLASTS.test(s.text)) continue;
			for (const { row, name, acts, receives } of present) {
				const hit = name.exec(s.text);
				if (!hit || out.some((o) => o.name === row.name)) continue;
				const before = s.text.slice(0, hit.index);
				const after = s.text.slice(hit.index + hit[0].length);
				/** The same words without the law's own citations: "(78 Stat. 197, as amended), 16 U.S.C. 779 through 779f". */
				const next = after.replace(/^\s*\([^)]*\)/, "").replace(/^,?\s*\d+ U\.?S\.?C\.?[^,;]*(?=,)/, "");
				if (TAKEN_FROM.test(before) || INSTANCE.test(before) || OTHER_THING.test(after)) continue;
				if (NAMED_BEFORE.test(before) && NAMED_AFTER.test(after)) continue;
				if (before.lastIndexOf("“") > before.lastIndexOf("”") || AMENDS_ANOTHER.test(before) || AMONG_OTHERS.test(after)) continue;
				if (row.type === "program" && (NEXT_IN_LIST.test(after) || /^,?\s+or (?:under )?the\s+[A-Z]/.test(next) || LAST_IN_LIST.test(before) || /\((?:unless|except|other than)\b[^)]*$/.test(before))) continue;
				// One of several named bodies: the sentence still works through the others.
				if (/\b(?:or|and)\s+(?:(?:by|from|to|with)\s+)?(?:the\s+)?(?:[A-Z][a-z]+,?\s+(?:of\s+)?(?:the\s+)?){0,2}$/.test(s.text.slice(0, hit.index)) || /^,\s+(?:or|and)\s+(?:the\s+)?[A-Z]/.test(s.text.slice(hit.index + hit[0].length)) || (row.type === "program" && /^\s+(?:or|and)\s+(?:the\s+)?[A-Z]/.test(s.text.slice(hit.index + hit[0].length)))) continue;
				if (row.type === "agency" ? !acts.test(s.text) && !receives.test(s.text) : !MODAL.test(s.text)) continue;
				out.push({ name: row.name, date: row.ended, trigger: hit[0], sentence: s.text, offset: s.offset, what: row.what, proofTitle: row.proofTitle, proofUrl: row.proofUrl });
			}
		}
		return out;
	};
}
