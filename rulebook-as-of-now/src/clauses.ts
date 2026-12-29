// ABOUTME: Reads how a past date limits the clause it stands in: an opening limit, a closed span, an end, or one act done once.
// ABOUTME: Deterministic and model-free; consulted only when no narrower sentence shape in detect.ts applies.
import type { DateMention } from "./dates.ts";
import type { FindingKind } from "./detect.ts";

/** A class of things fixed by when they came into being; the rule about them can still be live. */
export const COHORT = /\b(?!(?:need|used|required|permitted|allowed|authorized)\b)(?<!\b(?:be|been|is|are|being)\s+(?:\w+\s+){0,2})(?:\w+ed|built|made|sold|held|begun|paid|existing|in effect|in existence|in operation|in service|on hand|born|known|begin|began|beginning|ending|commenc\w+|entered into|written|laid|taken|given)\b(?:(?!\b(?:must|shall|should|will|may)\b)[^,;]){0,40}$/i;

const TO = "(?:until|through)";
const BY = "(?:by|by no later than|no later than|not later than|on or before|before|prior to)";
const MODAL = /\b(?:must|shall|may|will|need not|(?:is|are) (?:not )?(?:required|permitted|allowed|subject|available|exempt))\b/;
const HISTORY = /\b(?:was|were|had|did|gave|has been|have been)\b/;
/** The clause stops here, or only its purpose or place follows. */
const ENDS_CLAUSE = /^\s*(?:[.;:,]|$)/;
/** Words that make the date tell which people or things are meant. */
const SORTS = /\b(?:that|which|who|whom|whose|where|when|whether|if|unless|except|having)\b/i;
/** Duties that begin at a date and then carry on. */
const CARRIES_ON = /\b(?:maintain\w*|comply|complies|compliance|meet|ensure|install\w*|implement\w*|operat\w*|in place|in effect|keep|begin\w*|start\w*|continu\w*|each|every|annual\w*|monthly|quarterly|periodic\w*)\b/i;

const ONCE = "(?:initiate|design(?:ate)?|revise|develop|promulgate|review|remove|obligate|disburse|reassign|transfer|allocate|perform|furnish|provide|give|issue|make|adopt|publish|submit|file|complete|prepare|conduct|select|appoint|request|apply for|elect|decide|determine|propose|finish|close|pay|dispose of|withdraw|surrender|convert|report|supplement|update)";
const ONCE_DONE = "(?:initiated|designated|revised|developed|promulgated|reviewed|removed|obligated|disbursed|reassigned|transferred|allocated|performed|furnished|provided|given|issued|made|adopted|published|submitted|filed|completed|prepared|conducted|selected|appointed|requested|decided|determined|proposed|finished|closed|paid|disposed of|withdrawn|surrendered|converted|reported)";

const OPENING_LIMIT = new RegExp(`^\\d{0,3}(?:(?:However|Provided),?\\s+(?:that,?\\s+)?)?${TO}\\s+$`, "i");
const ANY_TIME_BEFORE = /\bmay,? at any time (?:before|prior to)\s+$/i;
/** What stands before the first date of a closed span: nothing but the time itself, or a statement that something is in force. */
const SPAN_LEAD = /(?:^(?:(?:Notwithstanding|However|In addition|Except)\b[^;:]*,\s+)?|[;:]\s+|\bthat\s+)(?:effective|(?:at any time |only )?(?:from|between|on or after|beginning(?: on)?)|(?:only )?(?:for|during) the (?:period|years?)(?: (?:from|of|beginning(?: on)?))?)\s+$/i;
const SPAN_IN_FORCE = /\b(?:shall|will) (?:be|remain) (?:effective|in effect|in force|valid|available|open)\s+(?:only\s+)?(?:from|between|for the period|during the period)\s+(?:from\s+)?$/i;
const SPAN_JOIN = /^,?\s*(?:and|through|to|until|and\s+(?:on or )?before|(?:and\s+)?ending(?: on)?)\s+$/i;
/** "are applicable until", "is staying the enforcement of … until", "is suspended until" */
const HOLDS = new RegExp(`\\b(?:is|are|shall be|will be|remains?|shall remain|will remain) (?:only )?(?:applicable|effective|valid|in effect|in force|suspended|stayed|waived|deferred|postponed|delayed|staying|suspending|deferring|postponing|delaying)\\b([^.;]{0,120}?)\\b${TO}\\s+$`, "i");
const ONLY_YEARS = /\bonly for (?:\w+ ){0,3}(?:years?|periods?|quarters?|months?) (?:beginning|ending|that begin|that end)\s+(?:on or )?(?:before|prior to)\s+$/i;
const NO_ENFORCEMENT = /^No (?:enforcement action|penalty|penalties|sanctions?) (?:will|shall) be (?:taken|imposed|assessed)\b[^.;]*\b(?:occurs?|occurring|committed|made|taken)\s+(?:on or )?(?:before|prior to)\s+$/i;
const RUNS_OUT = /\b(?:expires?|to expire|(?:will|shall) expire|ceases? to (?:apply|be effective|have effect|be in effect)|(?:will|shall) cease to (?:apply|be effective|have effect|be in effect))(?: and is revoked)?(?: on| at midnight on| effective)?\s+$/i;

const ACTIVE = new RegExp(`\\b(?:must|shall|will|may|should)\\s+(?:\\w+ly\\s+)?${ONCE}\\b([^;]{0,240}?)\\b${BY}\\s+$`, "i");
const PASSIVE = new RegExp(`\\b(?:must|shall|will|may|should) be ${ONCE_DONE}\\b([^;]{0,200}?)\\b${BY}\\s+$`, "i");
const IF_IN_TIME = new RegExp(`\\b(?:if|provided(?: that)?)\\s+(?:(?:an?|the|such|its|their|it|they)\\s+(?:[\\w-]+\\s+){0,4}?(?:is|are)\\s+)?(?:submitted|filed|received|postmarked)\\b([^.;]{0,100}?)\\b${BY}\\s+$`, "i");
const LAST_DAY = new RegExp(`\\b${BY}\\s*$`, "i");
const LAST_DAY_FIRST = /^(?:by|(?:no|not) later than|on or before)\s+$/i;
const MAY_ACT = new RegExp(`^,\\s+[^;]{0,200}?\\bmay\\s+(?:\\w+ly\\s+)?${ONCE}\\b`, "i");
const TO_BE_DONE = new RegExp(`,\\s+to be ${ONCE_DONE} ${BY}\\s+$`, "i");
const PLANNED_DATE = /\b(?:projected|anticipated|expected|scheduled|target|estimated) (?:\w+ )?date (?:for|of)\b[^.;]{0,160}\bis\s+$/i;

/** A list entry that allows one thing up to a date: "Hops until January 1, 2013." */
const LISTED_UNTIL = /^(?!.*\b(?:must|shall|will|may|is|are|was|were|be|not|no|never|kept|retain\w*|held|valid|would|has|have|had|issued|stands)\b)[^.;]{3,200}?\buntil\s+$/i;
const MAY_TAKE_UNTIL = /\bmay take until\s+$/i;
/** "For the 2013 fishing year—147,115 lb": a figure for that year alone. */
const FIGURE_FOR = /^(?:.{0,60}?—)?(?:\(\w+\)\s*)?For the $/;
const NOT_FOR_YEAR = /^This (?:section|paragraph|subpart|part) does not apply to [^.;,]{0,120}\bfor $/i;
const COVERING_YEARS = /^For [^.;,]{0,60}(?:, [^.;,]{0,40}){0,2}\bcontracts that cover $/i;

const MONEY = "(?:appropriations?|funds?|payments?|allowances?|allotments?|grants?|fees?|expenditures?|assessments?)";
const MONEY_FOR = new RegExp(`^(?:The |Any )?(?:[\\w-]+ ){0,3}${MONEY}\\b[^.;,]{0,60}\\b(?:for|in|during) (?:the )?$`, "i");
const IN_THE_SEASON = /\b(?:must|shall|may|will) (?:not )?be (?:added|carried|used|applied|counted|deducted|credited|paid|allowed)\b([^;]*)\b(?:in|for|during) the $/i;

const yearly = (d: DateMention) => /year$|^season$/.test(d.kind);

/** "in 2024 …, and will be adjusted in subsequent years", "must close by D, and conduct post-closure activities" */
const GOES_ON = /\b(?:subsequent|later|succeeding|following) (?:fiscal |calendar |plan )?years?\b|\byears? after (?:19|20)\d\d\b|^(?:[^.;]|\.(?=\d))*\band (?:conduct|maintain|continue|comply|keep)\b|\b(?:be|is|are) final\b/;

/** The duty belongs to a condition, supplies something lasting, finishes a standing plan, or follows another live clause. */
function stillBinds(before: string, act: RegExpExecArray): boolean {
	const lead = before.slice(0, act.index);
	if (/(?:before|prior to)\s+$/.test(before) && (/^No\b|\bno\b|\bnot\b|\bprovided (?:that )?the \w+ [^;]*\bwas\b/.test(before) || /\bdispose\b/.test(act[0]))) return true;
	if (/\b(?:for any period|costs?|charges|data|estimates?)\s*$/.test(before.replace(LAST_DAY, ""))) return true;
	return COHORT.test(before.replace(LAST_DAY, "")) || /\bapply\b[^;]*\bto\b|\bon (?:or|and) after\b/.test(act[0]) || /\b(?:which|that|who|as (?:the )?[\w ]{1,40})\s*$/.test(lead) || (lead.includes(";") && MODAL.test(lead)) || /\b(?:plan|program)\b[^;]*\bcompleted\b/i.test(before)
		|| (/^\w+ (?:\w+ly )?(?:provide|furnish|give)\b/i.test(act[0]) && !/\b(?:notice|notification|documentation|documents?|reports?|plans?|statements?|lists?|cop(?:y|ies)|certificat\w*|evidence|information|comments?|data)\b/i.test(act[1]));
}

export function classifyClause(body: string, d: DateMention, all: readonly DateMention[]): FindingKind | null {
	const before = body.slice(0, d.startOffset);
	const after = body.slice(d.endOffset);
	if (GOES_ON.test(after) || /\bexcept(?:ion)?\b[^;]*$|^Beginning\b|\bat the time of\b[^;]*\bor\b[^;]*$|\b(?:request\b[^;]*\bbased on|issued as part of)\b[^;]*$/.test(before)) return null;
	const ends = ENDS_CLAUSE.test(after);

	if (OPENING_LIMIT.test(before) && !HISTORY.test(after.slice(0, 160)) && /^,?\s+[a-z]/i.test(after)) return "window";
	if (ANY_TIME_BEFORE.test(before)) return "window";
	const first = all.find((o) => o.endOffset <= d.startOffset && SPAN_JOIN.test(body.slice(o.endOffset, d.startOffset)));
	if (first) {
		const lead = body.slice(0, first.startOffset);
		if (/^Effective\s+$/.test(lead) && /^\s*[:,—]/.test(after)) return "window";
		if (SPAN_LEAD.test(lead) && /^(?: inclusive)?,\s/.test(after) && MODAL.test(after) && !HISTORY.test(after.slice(0, MODAL.exec(after)!.index))) return "window";
		if (SPAN_IN_FORCE.test(lead) && ends) return "window";
	}
	if (yearly(d) && /^(?:During|In|For) (?:the years? |each of the years? )?$/.test(before) && /^(?: inclusive)?,\s/.test(after) && MODAL.test(after) && !/\b(?:\w+ed (?:the|an?|its|official|final|new)|that)\b/.test(after.slice(0, MODAL.exec(after)!.index))) return "period";
	if (LISTED_UNTIL.test(before) && /^\s*(?:[.;](?!”)|$)/.test(after)) return "window";
	if (MAY_TAKE_UNTIL.test(before) && /^ to \w+/.test(after)) return "deadline";
	if (yearly(d)) {
		const lead = first && yearly(first) ? body.slice(0, first.startOffset) : before;
		if (FIGURE_FOR.test(lead) && /^\s*—\s*[\d$]/.test(after)) return "period";
		if (NOT_FOR_YEAR.test(lead) && /^\s*[.;]/.test(after)) return "period";
		if (COVERING_YEARS.test(lead) && /^,\s/.test(after)) return "period";
	}
	const holds = HOLDS.exec(before);
	if (holds && ends && !SORTS.test(holds[1]) && !/\b(?:\w+ed|built|made|sold|born)\s*$/i.test(holds[1])) return "window";
	if ((ONLY_YEARS.test(before) || NO_ENFORCEMENT.test(before)) && /^\s*(?:[.,;]|$|\s(?:solely|because)\b)/.test(after)) return "window";
	if (RUNS_OUT.test(before) && !/\bup until\b/.test(before) && !/\bissued\b|\bnumbers?\b[^;]*,/i.test(before) && !/\beffective [^;]*\d,? and\s+expires\s*$/i.test(before) && !SORTS.test(before.slice(-120)) && /^\s*(?:[.;,]|$)/.test(after)) return "self-expiry";

	const act = ACTIVE.exec(before) ?? PASSIVE.exec(before);
	if (act && ends && !SORTS.test(act[1]) && !CARRIES_ON.test(before) && !stillBinds(before, act)) return "deadline";
	const inTime = IF_IN_TIME.exec(before);
	if (inTime && MODAL.test(before) && ends && !SORTS.test(inTime[1])) return "deadline";
	if (inTime && /^The\b[^;]*\bare subject to\b/.test(before) && ends) return "deadline";
	if (LAST_DAY_FIRST.test(before) && MAY_ACT.test(after)) return "deadline";
	if (TO_BE_DONE.test(before)) return "deadline";
	if (PLANNED_DATE.test(before) && /^\s*(?:[.;]|$)/.test(after)) return "promise";

	if (yearly(d) && all.every(yearly) && !/^\s*(?:through|to|and)\s+(?:fiscal|calendar|FY)\b/.test(after) && (MONEY_FOR.test(before) || (first && yearly(first) && MONEY_FOR.test(body.slice(0, first.startOffset)))) && !/^,? (?:and|or)\b[^.;]{0,30}\b(?:subsequent|later|succeeding|following)\b/.test(after) && /^[^.;]{0,120}\b(?:must|shall|will|may) be\b/.test(after)) return "period";
	const season = IN_THE_SEASON.exec(before);
	if (yearly(d) && season && !SORTS.test(season[1]) && ends) return "period";
	return null;
}
