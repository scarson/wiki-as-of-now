// ABOUTME: Finds passages whose own stated date or period has passed, from regulation text alone.
// ABOUTME: Deterministic and model-free; the as-of date is always injected, never read from the clock.
import { findDates, type DateMention } from "./dates.ts";
import { splitSentences } from "./sentences.ts";

export const DETECTOR_VERSION = "0.1.0";

export type FindingKind = "self-expiry" | "window" | "deadline" | "period" | "promise";

export interface Finding {
	kind: FindingKind;
	/** The day the passage's own time ran out, ISO yyyy-mm-dd. */
	date: string;
	/** The date or period exactly as the passage writes it. */
	dateText: string;
	sentence: string;
	/** Offset of the sentence in the passage text. */
	offset: number;
	/** Plain statement of why it is listed. States a fact about a date, never advice. */
	why: string;
}

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";

/** The main verb of a live rule. Case matters: "May" is a month. */
const MODAL = /\b(?:must|shall|may|will|can|need not|should|is|are|applies|apply|does not|do not)\b/;

/** The clause after a date tells history or states a fact about someone, so the date does not limit a rule. */
const TELLS_HISTORY = /\b(?:was|were|had|has|have|did)\b/;

function rulesAfter(after: string): boolean {
	const verb = MODAL.exec(after);
	if (verb === null || /^,?\s*then\b/.test(after)) return false;
	const lead = after.slice(0, verb.index);
	const history = TELLS_HISTORY.exec(lead);
	return history === null || /\b(?:if|that|which|who|whose|where|when)\b/.test(lead.slice(0, history.index));
}

/** Leading designators and a short run-in heading: "(b) Transition. " */
const OPENING = /^(?:\([^)\s]{1,5}\)\s*)*(?:[A-Z][^.]{0,80}\.\s+)?/;

/** Wording that keeps a dated rule alive past its date, or makes the end conditional. */
const CONTINUES =
	/\b(?:thereafter|each (?:subsequent|succeeding|following|year)|every (?:year|\w+ years)|(?:and|or) (?:any |each |all )?(?:subsequent|succeeding|later|future|following)|annually|and beyond|(?<!\bon )and after|(?<!\bon )or after|unless|or (?:until )?(?:a|such|any) (?:later|other|earlier)|whichever (?:\w+ ){0,3}(?:later|last|latest)|the later of|extended|further extends?|or later|whenever|or,? until|on an annual basis|for the first year,? and|and subsequently)\b|\bevery (?:[\w-]+ ){1,4}after\b|, or (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2} of\b/i;

const EXAMPLE_PARAGRAPH = /^(?:\([^)\s]{1,5}\)\s*)*Examples?\b/;
/** Lettered or lone-initial actors ("Employee A", "B paid") mark a made-up story. */
const STORY = /\b(?:Corporation|Corp\.|Employee|Employer|Taxpayer|Company|Partnership|Bank|Trust|Plan|State|Borrower|Participant|Individual|Member|Firm|Seller|Buyer|Patient|Hospital)\s+(?:[A-HJ-Z]|[A-Z]{2})(?=[\s,.;'’](?!\.))|(?:^|[\s,])(?:[B-HJ-Z]|A(?= (?:is|was|has|had|must|may|will|sells|sold|paid|filed|makes|made|elects|elected)\b))(?=(?:'s|’s)?\s+(?:is|was|has|had|must|may|will|sells|sold|paid|pays|filed|files|makes|made|elects|elected|buys|bought|owns|owned|receives|received|transfers|transferred)\b)|\bthe same facts\b/;

/** The passage speaking about itself. */
const SELF = "(?:section|paragraph|subpart|part|subparagraph|appendix|rule|regulation|regulations|provision|provisions|exemption|exception|waiver|authority|program|requirement|requirements|SFAR|Special Federal Aviation Regulation)";
const SELF_ENDS = new RegExp(
	`\\b(?:(?:this|these|the provisions of this)\\s+(?:\\w+\\s+){0,2}${SELF}|the (?:authority|program|exemption|waiver|requirements?)\\b[^.;]{0,80}?(?:this|under|of)\\b)[^.;]{0,120}?` +
	"\\b(?:expires?|will expire|shall expire|terminates?|will terminate|shall terminate|sunsets?|ceases?(?: to (?:be effective|apply|have effect|be in effect))?|" +
	"(?:is|are|remains?|will be|shall be|will remain|shall remain) (?:effective|applicable|in effect|in force)[^.;]{0,60}?(?:until|through)|appl(?:y|ies)(?: only)? (?:until|through))" +
	"(?:\\s+(?:on|at|as of|at midnight on|at the end of|effective|after|at the close of))*\\s+$", "i");

/** "This section does not apply after …": the end is written as a start of not applying. */
const SELF_STOPS = new RegExp(`\\b(?:this|these|the provisions of this)\\s+${SELF}\\s+(?:do|does|shall|will) not apply(?: on (?:and|or))? after\\s+$`, "i");
const PROVISION_EXPIRES = /\b(?:requirements?|provisions?|exemptions?|waivers?|rules?|exceptions?|authority)\b[^.;]{0,150}\b(?:will|shall) expire (?:on|at midnight on)\s+$/i;

const TAKES_OVER = new RegExp(`(?:[,;]|\\band)\\s+(?:on and after|on or after|beginning(?: on)?|starting(?: on)?|effective|after)\\s+(?:${MONTH}|FY|fiscal year)\\s`);

/** A run-in heading that confines its paragraph to a closed period: "Accident years 1988 through 1991." */
const NOT_A_HEADING = /^(?:§|(?:However|See|Section|For purposes|Applicability|Effective)\b)|\bsee\b|\b(?:evidence|proof|persons?|means|that|who|which|consistent|last|latest|base|declaration|participation|taxes|sales|arising|carried)\b|\b(?:carryovers?|limitation|losses?|property|amounts?) from\b/i;
const LEADS_ELSEWHERE = /\bdo(?:es)? not include\b|\bbase period\b|\b[Ss]ee\b|\bsubsequent\b|\brevised as of\b|\bas (?:it appeared|contained) in\b/;
const PERIOD_HEADING = /\b(?:(?:taxable|tax|fiscal|cost reporting|calendar|reporting|crop|award|rate) (?:years?|periods?)|distributions?|discharges|services|reports|returns|elections (?:made|filed)|expenditures)\b(?:(?!\b(?:from|sales?|property|held|established|acquired|transferred|grants|deaths?|loans?|declaration|executed|taxes)\b)[^.;,]){0,100}?\b(?:before|prior to|through|until)\s+$/i;

/** States a past amount or rule: "Prior to 1988, the special tax rates were as follows". */
const PAST_RULE = /^,\s+(?:the|an?|each|all) (?:[\w()-]+ ){0,5}(?:rates?|rules?|requirements?|limits?|limitations?|amounts?|fees?|thresholds?|standards?|procedures?|percentages?)\b[^.;]{0,80}?\b(?:was|were)\b/i;

const WINDOW_OPEN = /^(?:until|through|prior to|before|up to|up until)\s+(?:midnight (?:on|of) |the close of business on |the end of )?$/i;
const WINDOW_CLOSE = /\b(?:until|through)\s+(?:midnight (?:on|of) |the close of business on |the end of )?$/i;
const RANGE_OPEN = /^(?:from|between|beginning|starting|effective|for the period|during the period|for the period from|during the period from)\s+(?:on\s+|of\s+|from\s+|beginning\s+(?:on\s+)?)?$/i;

const ONE_TIME_ACT =
	"(?:submit|submitted|file|filed|report|reported|request|requested|register|registered|notify|notified|elect|elected|publish|published|" +
	"certify|certified|postmarked|received|enroll|enrolled|petition|return|returned|apply for|make (?:an?|the|its|their) (?:\\w+ ){0,2}(?:elections?|notifications?|requests?|submissions?)|send|sent|mail|mailed|transmit|transmitted|complete|completed|(?:provide|deliver)(?:d|ed)?(?![^;]{0,80}\\b(?:services?|coverage|access|support|care)\\b))";
const BY = "(?:by|no later than|not later than|on or before|before|prior to)\\s+(?:the close of business on |midnight on |close of business on )?";
const DEADLINE = new RegExp(`\\b(?:must|shall|will|is required to|are required to|should|are due|is due)\\b[^;]{0,200}?\\b${ONE_TIME_ACT}\\b[^;]{0,200}?\\b${BY}$|\\b(?:is|are) due(?: to [^;]{0,60}?)? (?:on|${BY.replace("\\s+", "\\s+")})\\s*$`, "i");

const AGENCY = "(?:the (?:\\w+ ){0,3}(?:secretary|commission|administrator|department|agency|board|director|commissioner|corporation|bureau|service|office|council|under secretary|assistant secretary)|we|[A-Z]{2,6}|the [A-Z]{2,6})";
const PROMISE = new RegExp(`(?:^|[,.]\\s+|\\)\\s*)(${AGENCY})\\s+(?:will|shall|expects? to|plans? to|intends? to|is scheduled to|anticipates?)\\s+(?:\\w+ )?(?:publish|issue|review|evaluate|conduct|complete|report|propose|determine|develop|establish|initiate|begin|submit|prepare|reexamine|reevaluate|consider|promulgate|announce)\\b[^;]{0,200}?\\b(?:${BY}|in |during )$`, "i");

/** A class of things fixed by when they came into being; the rule about them can still be live. */
const COHORT = /\b(?!(?:need|used|required|permitted|allowed|authorized)\b)(?<!\b(?:be|been|is|are|being)\s+(?:\w+\s+){0,2})(?:\w+ed|built|made|sold|held|begun|paid|existing|in effect|in existence|in operation|in service|on hand|born|known|begin|began|beginning|ending|commenc\w+|entered into|written|laid|taken|given)\b[^,;]{0,40}$/i;

/** "shall not apply until D" says when something starts, not when it ends. */
const NOT_UNTIL = /\b(?:not|no|never)\b[^.;]{0,120}\b(?:until|before|prior to)\s+$/i;

/** Past service, exposure or membership that still decides who qualifies. */
const PAST_EVENT = /\b(?:those|persons?|anyone|individuals?|veterans?|members?)\s+(?:who|that)\b[^;]{0,200}$|(?<!\bextend )\bthe period [^;]{0,80}$/i;

/** Opens a made-up scenario; the rest of the paragraph usually continues it. */
const DESIGNATORS = /^(?:\([^)\s]{1,5}\)\s*)*/;
const SCENARIO = /^Thus,|\b(?:for example|for instance|assum(?:e|es|ing)|suppose|to illustrate|illustration)\b|\be\.g\./i;

/** An if-clause or definition that a list item completes: its dates decide who is covered. */
const CONDITION_LIST = /\b(?:if|who|when|whether|means|qualif\w+|eligib\w+|either|one of|any of|following (?:criteria|conditions))\b[^.]*[:—]\s*$/i;

/** Records and products described by the span of years they come from. */
const DATA_SPAN = /\b(?:histor(?:y|ies)|data|catch|landings?|interest|base period|issue dates?|editions?|revisions?|names|records?|documented|earned|accrued|period|deliver(?:y|ed)|assigned|registered|landed|bonds?)\b[^,;]{0,60}$/i;
/** "from 2009 …": the first date of a span written in the middle of a sentence. */
const SPAN_START = new RegExp(`(?:\\b(?:from|between|for)\\s+)?(?:${MONTH}\\s+)?(?:\\d{1,2},?\\s+)?(?:\\b\\d{4}|\\b${MONTH}(?:\\s+\\d{1,2})?),?\\s+$`);
const IN_FORCE = /\b(?:effective|appl(?:y|ies)|applicable|in effect|in force|enforced|(?:is|are|be|remains?) (?:\w+ )?(?:valid|available|closed|open|prohibited))\b[^;]{0,60}$/i;

/** "shall pay an increased tax for the period January 1, 1988, through June 30, 1988" */
const PAYS_FOR = /\b(?:shall|must) pay\b[^.;]{0,80}\bfor the period\s+$/i;

/** A main rule goes on and only an exception or a starting point carries the date. */
const EXCEPTION = /\b(?:except(?: that| for)|provided,? (?:(?:however,? )?that\b|(?=until\b|through\b|before\b))|beginning with|commencing (?:with|on)|starting with)\b[^;]*$/i;

/** Words that turn a clause into a test of who or what is covered. */
const SORTS = /\b(?:that|which|who|whose|if|when|where|unless|having|with respect to|considered as|including|evidence of|history of)\b/i;

const PERIOD_OPEN = /^(?:for|during|in)\s+(?:the\s+|each of (?:the\s+)?)?$/i;

const reason: Record<FindingKind, (text: string) => string> = {
	"self-expiry": (d) => `The passage states its own end date, ${d}. That date has passed.`,
	window: (d) => `The passage applies only until ${d}. That date has passed.`,
	deadline: (d) => `The passage sets a one-time deadline of ${d}. That date has passed.`,
	period: (d) => `The passage covers only ${d}. That period has ended.`,
	promise: (d) => `The passage says an agency will act by ${d}. That date has passed.`,
};

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function inParentheses(body: string, d: DateMention): boolean {
	const before = body.slice(0, d.startOffset);
	return before.lastIndexOf("(") > before.lastIndexOf(")") && body.indexOf(")", d.endOffset) >= 0;
}

/** The words between the duty and the date: a condition there means the date belongs to the condition. */
function dateBelongsToDuty(before: string): boolean {
	if (/\bmust have (?:been|previously)\b[^;]*\bbefore\s+$|\b(?:plan|program)\b[^;]*\bcompleted\b[^;]*$/i.test(before)) return false;
	if (/\bon or after\b[^;]{5,40}\band on or before\s+$/i.test(before)) return false;
	if (!/(?<!\bon or )\b(?:before|prior to|in|during)\s+$/i.test(before)) return !/\b(?:which|that|who) (?:must|shall|will|should)\b[^,;]*$/i.test(before) && !/\b(?:considered as|for which)\b[^;]*$/i.test(before);
	const duty = [...before.matchAll(/\b(?:must|shall|will|should|required to)\b/g)].at(-1);
	return duty !== undefined && !SORTS.test(before.slice(duty.index)) && !/\b(?:which|that|who)\s+$/i.test(before.slice(0, duty.index));
}

/** "from D1 through D2" with nothing but the joining words between the two dates. */
function closesRange(body: string, d: DateMention, all: DateMention[]): boolean {
	return all.some((o) => o.endOffset <= d.startOffset && (RANGE_OPEN.test(body.slice(0, o.startOffset)) || PERIOD_OPEN.test(body.slice(0, o.startOffset))) && /^,?\s*(?:and\s+)?(?:through|to|until|and|prior to|before)(?:\s+ending(?: on)?)?\s+$/i.test(body.slice(o.endOffset, d.startOffset)));
}

function endsPaidPeriod(body: string, d: DateMention, all: DateMention[]): boolean {
	return all.some((o) => o.endOffset <= d.startOffset && PAYS_FOR.test(body.slice(0, o.startOffset)) && /^,?\s*(?:through|to|until)\s+$/i.test(body.slice(o.endOffset, d.startOffset)));
}

function closesWindow(before: string, after: string): boolean {
	if (!WINDOW_CLOSE.test(before) || !/^\s*(?:[.,;:)]|$)/.test(after)) return false;
	if (!/\b(?:may|must|shall|will|need not|can)\b[^;]*$/.test(before)) return false;
	const lead = before.replace(WINDOW_CLOSE, "");
	if (/\bexcept\b/i.test(before)) return false;
	if (SPAN_START.test(lead)) return IN_FORCE.test(lead) && !DATA_SPAN.test(lead.replace(SPAN_START, ""));
	return /\buntil\s/i.test(before.slice(lead.length)) || /\bextend\b[^;]*$/.test(lead) || !DATA_SPAN.test(lead);
}

function classify(body: string, d: DateMention, all: DateMention[], enclosing: string): FindingKind | null {
	const before = body.slice(0, d.startOffset);
	const after = body.slice(d.endOffset);

	// "until 2019 …, and after January 1, 2020, …": the sentence as a whole still sets a live rule.
	if (TAKES_OVER.test(after) || /^,?\s*after which\b/.test(after)) return null;
	const closes = /^\s*(?:[.;]|$)/.test(after);
	if (closes && !EXCEPTION.test(before) && (SELF_STOPS.test(before) || PROVISION_EXPIRES.test(before))) return "self-expiry";
	if (inParentheses(body, d) || /^[^;]{0,200}?\b(?:after|beginning|since)\s+(?:that date|such date)\b/i.test(after) || new RegExp(`\\b(?:after|beginning(?: on)?|on and after)\\s+${escape(d.text)}`, "i").test(after)) return null;
	if (closes && endsPaidPeriod(body, d, all)) return "window";
	if (NOT_UNTIL.test(before) || PAST_EVENT.test(before)) return null;
	if (SELF_ENDS.test(before)) return "self-expiry";
	if (EXCEPTION.test(before)) return null;
	const sorts = CONDITION_LIST.test(enclosing);
	if (!sorts && WINDOW_OPEN.test(before) && (rulesAfter(after) || PAST_RULE.test(after))) return "window";
	if (!sorts && closesRange(body, d, all) && rulesAfter(after)) return "window";
	if (PERIOD_OPEN.test(before) && (d.kind === "fiscal-year" || d.kind === "season" || d.kind === "calendar-year") && !/^,?\s*(?:through|to|and|or)\s+(?:FY|fiscal|calendar|\d{4})/i.test(after) && rulesAfter(after)) return "period";
	if (closesWindow(before, after)) return "window";
	if (COHORT.test(before.replace(new RegExp(`\\b(?:until|through|${BY})\\s*$`, "i"), ""))) return null;
	if (!dateBelongsToDuty(before)) return null;
	// "The form must be filed each quarter; for 1984 it must be filed by …": the undated clause goes on.
	const clause = before.lastIndexOf(";");
	if (clause > 0 && MODAL.test(before.slice(0, clause)) && !all.some((o) => o !== d && o.endOffset <= clause && o.kind !== "year")) return null;
	if (PROMISE.test(before)) return "promise";
	if (DEADLINE.test(before)) return "deadline";
	return null;
}

function isPeriodHeading(sentence: string, d: DateMention): boolean {
	const title = sentence.replace(DESIGNATORS, "");
	return title.length < 200 && sentence.slice(d.endOffset) === "." && !MODAL.test(title) && !NOT_A_HEADING.test(title) && PERIOD_HEADING.test(sentence.slice(0, d.startOffset));
}

function insideQuotes(body: string, d: DateMention): boolean {
	const before = body.slice(0, d.startOffset);
	return before.lastIndexOf("“") > before.lastIndexOf("”");
}

/**
 * Finds expired passages in one paragraph of regulation text.
 * `context` holds the enclosing paragraphs, outermost first; a list item can only be read with the text that opens the list.
 */
export function detectText(text: string, asOf: string, context: string[] = []): Finding[] {
	const out: Finding[] = [];
	if (EXAMPLE_PARAGRAPH.test(text)) return out;
	const sentences = splitSentences(text);
	for (const s of sentences) {
		if (SCENARIO.test(s.text)) break;
		if (s.text.endsWith("?") || STORY.test(s.text) || CONTINUES.test(s.text)) continue;
		const lead = OPENING.exec(s.text)?.[0].length ?? 0;
		const body = s.text.slice(lead);
		const dates = findDates(body);
		if (dates.length === 0 || dates.some((d) => d.end >= asOf)) continue;
		for (const d of dates) {
			if (insideQuotes(body, d)) continue;
			const kind = classify(body, d, dates, context.at(-1) ?? "");
			if (!kind && s.offset === 0 && isPeriodHeading(body, d)) {
				const next = sentences[1];
				if (next && (LEADS_ELSEWHERE.test(next.text) || CONTINUES.test(next.text))) break;
				const quote = next ? text.slice(0, next.offset + next.text.length) : s.text;
				out.push({ kind: "window", date: d.end, dateText: d.text, sentence: quote, offset: 0, why: `The passage covers only the time before or up to ${d.text}. That time has passed.` });
				break;
			}
			if (!kind) continue;
			out.push({ kind, date: d.end, dateText: d.text, sentence: s.text, offset: s.offset, why: reason[kind](d.text) });
			break;
		}
	}
	return out;
}
