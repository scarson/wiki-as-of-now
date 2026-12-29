// ABOUTME: Shapes findings into the records shown on the public page, each with links to official proof.
// ABOUTME: References are kept only when official records show the target existed and is gone.
import { proofLinks, type Existence } from "./evidence.ts";
import type { LocatedFinding } from "./scan.ts";

export interface PublicRecord {
	id: string;
	/** "12 CFR 1005.32(a)(2)" */
	cite: string;
	agency: string;
	heading: string;
	kind: LocatedFinding["kind"];
	/** Day the date passed or the target disappeared; "" when only an annual edition brackets it. */
	date: string;
	trigger: string;
	quote: string;
	why: string;
	/** The passage in today's official text. */
	link: string;
	/** Federal Register citations from the section's official history note. */
	history: string[];
	proofTitle?: string;
	proofUrl?: string;
	was?: string;
	gone?: string;
}

const QUOTE_MAX = 700;

/** Cuts a long passage to a window around the trigger, marking each cut with an ellipsis. */
export function excerpt(text: string, trigger: string): string {
	if (text.length <= QUOTE_MAX) return text;
	const at = Math.max(0, text.indexOf(trigger));
	let from = Math.max(0, at - QUOTE_MAX / 2);
	let to = Math.min(text.length, at + trigger.length + QUOTE_MAX / 2);
	if (from > 0) from = text.indexOf(" ", from) + 1;
	if (to < text.length) to = Math.max(at + trigger.length, text.lastIndexOf(" ", to));
	return `${from > 0 ? "… " : ""}${text.slice(from, to)}${to < text.length ? " …" : ""}`;
}

/** Newest first, because the latest amendment is the likeliest source of the current wording. */
export function registerCitations(history: string): string[] {
	return [...new Set([...history.matchAll(/\b(\d{1,3}) FR (\d{1,6})\b/g)].map((m) => `${m[1]} FR ${m[2]}`))].reverse();
}

export function currentLink(f: Pick<LocatedFinding, "title" | "section" | "label" | "type">): string {
	const base = `https://www.ecfr.gov/current/title-${f.title}`;
	if (f.type === "APPENDIX") return `${base}/appendix-${encodeURIComponent(f.section.replace(/ /g, "-"))}`;
	return `${base}/section-${f.section}${f.label ? `#p-${f.section}${f.label}` : ""}`;
}

export function toPublicRecord(f: LocatedFinding & { agency: string }, existence: ReadonlyMap<string, Existence>): PublicRecord | null {
	const cite = f.type === "APPENDIX" ? `${f.title} CFR ${f.section}` : `${f.title} CFR ${f.section}${f.label}`;
	const record: PublicRecord = {
		id: `${f.title}|${f.section}|${f.passage}|${f.kind}|${f.target ?? f.trigger}`,
		cite, agency: f.agency, heading: f.heading, kind: f.kind, date: f.date, trigger: f.trigger,
		quote: excerpt(f.quote, f.trigger), why: f.why, link: currentLink(f), history: registerCitations(f.history),
	};
	if (f.kind === "ended") return { ...record, proofTitle: f.proofTitle, proofUrl: f.proofUrl };
	if (f.kind !== "reference") return record;
	const proof = existence.get(f.target!);
	if (!proof?.existed) return null;
	const m = /^(\d+) CFR (part )?(.+)$/.exec(f.target!)!;
	const target = m[2] ? { title: +m[1], part: m[3], section: null } : { title: +m[1], part: m[3].slice(0, m[3].indexOf(".")), section: m[3] };
	const when = proof.goneSince
		? `The official record shows it there until ${proof.goneSince}.`
		: `It was last found in the ${proof.lastSeen!.slice(0, 4)} official edition.`;
	return { ...record, date: proof.goneSince ?? "", why: `${f.why} ${when}`, ...proofLinks(target, proof) };
}
