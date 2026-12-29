// ABOUTME: Finds passages whose own stated date or period has passed, from regulation text alone.
// ABOUTME: Deterministic and model-free; the as-of date is always injected, never read from the clock.
import { classifyClause, COHORT } from "./clauses.ts";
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
const MODAL = /\b(?:must|shall|may|will|can|constitutes?|need not|should|is|are|applies|apply|does not|do not)\b/;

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
const OPENING = /^(?:\([^)\s]{1,5}\)\s*)*(?:Note:\s+)?(?:[A-Z][^.]{0,80}\.\s+)?/;

/** Wording that keeps a dated rule alive past its date, or makes the end conditional. */
const CONTINUES =
	/\b(?:thereafter|each (?:subsequent|succeeding|following|year)|every (?:year|\w+ years)|(?:and|or) (?:for )?(?:any |each |all )?(?:subsequent|succeeding|later|future|following)|annually|and beyond|(?<!\bon )and after|(?<!\bon )or after|unless|or (?:until )?(?:a|such|any) (?:later|other|earlier)|whichever (?:\w+ ){0,3}(?:later|last|latest)|the later of|extended|further extends?|or later|whenever|or,? until|on an annual basis|for the first year,? and|each of the remaining|for each taxable year for which|and subsequently)\b|\bevery (?:[\w-]+ ){1,4}after\b|, or (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2} of\b/i;

const OPENS_UNTIL = /^(?:until|through|prior to|before|by|no later than|on or before)\s|^[^,;]{0,120}\b(?:must|shall|will), by\s/i;
/** An "unless" about weekends, or about the work done while the window was open, does not move the end. */
function keepsGoing(sentence: string, body: string): boolean {
	let text = sentence.replace(/\bunless (?:that|the|it)\b(?: (?:day|date))? (?:is|falls on) an? (?=(?:Federal |legal )*(?:holiday|weekend|Saturday|Sunday))/gi, "");
	text = text.replace(/\bunless (?:earlier|sooner|previously) (?:superseded|terminated|revoked|cancell?ed|withdrawn)\b/gi, "");
	text = text.replace(/\bannually or more\b/g, "").replace(/\bunless (?:you|it|they|the [\w ]{1,40}) (?:are|is|have|has) already\b/gi, "").replace(/^((?:\([^)\s]{1,5}\)\s*)*)Unless [^,;]{0,100},/, "$1");
	text = text.replace(/\beach year from (?:19|20)\d\d (?:through|to) (?:19|20)\d\d\b/gi, "");
	if (OPENS_UNTIL.test(body)) text = text.replace(/\bunless\b(?![^.;]{0,80}\b(?:exten|renew|earlier|sooner|later|revoked|terminat|supersed))/gi, "");
	return CONTINUES.test(text);
}

const EXAMPLE_PARAGRAPH = /^(?:\([^)\s]{1,5}\)\s*)*Examples?\b/;
/** Lettered or lone-initial actors ("Employee A", "B paid") mark a made-up story. */
const STORY = /\bCORP \d|\b(?:Corporation|Corp\.|Employee|Employer|Taxpayer|Company|Partnership|Bank|Trust|Plan|State|Borrower|Participant|Individual|Member|Firm|Seller|Buyer|Patient|Hospital)\s+(?:[A-HJ-Z]|[A-Z]{2})(?=[\s,.;'’](?!\.))|(?:^|[\s,])(?:[B-HJ-Z]|A(?= (?:is|was|has|had|must|may|will|sells|sold|paid|filed|makes|made|elects|elected)\b))(?=(?:'s|’s)?\s+(?:is|was|has|had|must|may|will|sells|sold|paid|pays|filed|files|makes|made|elects|elected|buys|bought|owns|owned|receives|received|transfers|transferred)\b)|\bthe same facts\b/;

/** The passage speaking about itself. */
const SELF = "(?:section|paragraph|subpart|part|subparagraph|appendix|rule|regulation|regulations|provision|provisions|exemption|exception|waiver|authority|program|requirement|requirements|SFAR|Special Federal Aviation Regulation)";
const SELF_ENDS = new RegExp(
	`\\b(?:(?:this|these|the provisions of this)\\s+(?:\\w+\\s+){0,2}${SELF}|the (?:authority|program|exemption|waiver|requirements?)\\b[^.;]{0,80}?(?:this|under|of)\\b)[^.;]{0,120}?` +
	"\\b(?:expires?|ends(?= on\\s)|will expire|shall expire|terminates?|will terminate|shall terminate|sunsets?|ceases?(?: to (?:be effective|apply|have effect|be in effect))?|" +
	"(?:is|are|remains?|will be|shall be|will remain|shall remain) (?:effective|applicable|in effect|in force)[^.;]{0,60}?(?:until|through)|appl(?:y|ies)(?: only)? (?:until|through))" +
	"(?:\\s+(?:on|at|as of|at midnight on|at the end of|effective|after|at the close of(?: business on)?|the \\w+ period that ends))*\\s+$", "i");

/** "This section does not apply after …": the end is written as a start of not applying. */
const SELF_STOPS = new RegExp(`\\b(?:this|these|the provisions of this)\\s+${SELF}\\s+(?:do|does|shall|will) not apply(?: on (?:and|or))? after\\s+$`, "i");
const PROVISION_EXPIRES = /\b(?:requirements?|provisions?|exemptions?|waivers?|rules?|exceptions?|authority)\b[^.;]{0,150}\b(?:will|shall) expire (?:on|at midnight on)\s+$/i;

/** "These variances and permits expire on D." */
const PAPERS_EXPIRE = /^(?![^;]*\b(?:which|was|were|submitted|submittals?)\b)[^;]*\b(?:agreements?|variances?|permits?|certificates?|authorizations?|licenses?|approvals?|contracts?)\b[^.;]{0,120}\b(?:(?:shall |will )?expire|expires) (?:on|at midnight on)\s+$/i;

const TAKES_OVER = new RegExp(`(?:[,;]|\\band)\\s+(?:on and after|on or after|beginning(?: on)?|starting(?: on)?|effective|after)\\s+(?:${MONTH}|FY|fiscal year)\\s`);

/** A run-in heading that confines its paragraph to a closed period: "Accident years 1988 through 1991." */
const NOT_A_HEADING = /^(?:§|(?:However|See|Section|For purposes|Applicability|Effective)\b)|\bsee\b|\b(?:evidence|proof|persons?|means|that|who|which|consistent|last|latest|base|declaration|participation|taxes|sales|arising|carried)\b|\b(?:carryovers?|limitation|losses?|property|amounts?) from\b/i;
const LEADS_ELSEWHERE = /\bare contained in §|\bdo(?:es)? not include\b|\bbase period\b|\b[Ss]ee\b|\bsubsequent\b|\brevised as of\b|\bas (?:it appeared|contained) in\b/;
const PERIOD_HEADING = /\b(?:(?:taxable|tax|fiscal|cost reporting|calendar|reporting|crop|award|rate) (?:years?|periods?)|distributions?|discharges|services|reports|returns|elections (?:made|filed)|expenditures)\b(?:(?!\b(?:from|sales?|property|held|established|acquired|transferred|grants|deaths?|loans?|declaration|executed|taxes)\b)[^.;,]){0,100}?\b(?:before|prior to|through|until)\s+$/i;

/** States a past amount or rule: "Prior to 1988, the special tax rates were as follows". */
const PAST_RULE = /^,\s+(?:the|an?|each|all) (?:[\w()-]+ ){0,5}(?:rates?|rules?|requirements?|limits?|limitations?|amounts?|fees?|thresholds?|standards?|procedures?|percentages?)\b[^.;]{0,80}?\b(?:was|were)\b/i;

const WINDOW_OPEN = /^(?:at any time (?=prior|before))?(?:until|through|prior to|before|up to|up until)\s+(?:midnight (?:on|of) |the close of business on |the end of )?$/i;
const WINDOW_CLOSE = /\b(?:until|through)\s+(?:at least |midnight (?:on|of) |the close of business on |the end of )?$/i;
const RANGE_OPEN = /^(?:from|between|beginning|starting|effective|for the period|during the period|for the period from|during the period from)\s+(?:on\s+|of\s+|from\s+|beginning\s+(?:on\s+)?)?$/i;

const ONE_TIME_ACT =
	"(?:submit|submitted|file|filed|report|reported|request|requested|register|registered|notify|notified|elect|elected|publish|published|" +
	"certify|certified|postmarked|received|adopt|adopted|contact|terminate|enroll|enrolled|petition|return|returned|apply for|make (?:an?|the|its|their) (?:\\w+ ){0,2}(?:elections?|notifications?|requests?|submissions?)|send|sent|mail|mailed|transmit|transmitted|complete(?! (?:collection|set|list|copy)\\b)|completed|(?:provide|deliver)(?:d|ed)?(?![^;]{0,80}\\b(?:services?|coverage|access|support|care|treatment|filtration)\\b))";
const BY = "(?:by|by no later than|by not later than|no later than|not later than|on or before|before|prior to)\\s+(?:the close of business on |midnight on |close of business on )?";
const DEADLINE = new RegExp(`\\b(?:must|shall|will|is required to|are required to|should|are due|is due)\\b[^;]{0,200}?\\b${ONE_TIME_ACT}\\b[^;]{0,200}?\\b${BY}$|\\b(?:is|are) due(?: to [^;]{0,60}?)? (?:on|${BY.replace("\\s+", "\\s+")})\\s*$`, "i");

/** "The election … must be made before D", "make this revocation by sending … before D" */
const CHOICE_MADE = new RegExp(`\\b(?:elections?|revocations?|requests?|applications?)\\b[^;]{0,160}?\\b(?:must|shall|may)(?: also)? (?:have been|be) (?:made|revoked|filed)\\b[^;]{0,120}?\\b${BY}$`, "i");
/** "shall provide location no later than D" starts a service; providing a document is done once. */
const KEEPS_PROVIDING = /\bprovide\b(?![^;]*\b(?:notice|notification|documentation|report|plan|statement|list|cop(?:y|ies)|certification|evidence|information)\b)/i;
const BY_SENDING = new RegExp(`\\bby (?:filing|sending|submitting|mailing|notifying)\\b[^;]{0,120}?\\b${BY}$`, "i");

const AGENCY = "(?:the (?:\\w+ ){0,3}(?:secretary|commission|administrator|department|agency|board|director|commissioner|corporation|bureau|service|office|council|under secretary|assistant secretary)|we|[A-Z]{2,6}|the [A-Z]{2,6})";
const PROMISE = new RegExp(`(?:^|[,.]\\s+|\\)\\s*)(${AGENCY})\\s+(?:will|shall|expects? to|plans? to|intends? to|is scheduled to|anticipates?)\\s+(?:\\w+ )?(?:publish|issue|review|record|evaluate|conduct|complete|report|propose|determine|develop|establish|initiate|begin|submit|prepare|reexamine|reevaluate|consider|promulgate|announce)\\b[^;]{0,200}?\\b(?:${BY}|in |during )$`, "i");

/** "shall not apply until D" says when something starts, not when it ends. */
const NOT_UNTIL = /\b(?:not|no|never)\b[^.;]{0,120}\b(?:until|before|prior to)\s+$/i;

/** Past service, exposure or membership that still decides who qualifies. */
const PAST_EVENT = /\b(?:those|persons?|anyone|individuals?|veterans?|members?)\s+(?:who|that)\b[^;]{0,200}$|(?<!\bextend )\bthe period (?:(?!\b(?:must|shall|may|will)\b)[^;]){0,80}$/i;

/** Opens a made-up scenario; the rest of the paragraph usually continues it. */
const DESIGNATORS = /^(?:\([^)\s]{1,5}\)\s*)*/;
const SCENARIO = /^Thus,|\b(?:for example|for instance|assum(?:e|es|ing)|suppose|to illustrate|illustration)\b|\be\.g\./i;

/** An if-clause or definition that a list item completes: its dates decide who is covered. */
const CONDITION_LIST = /\b(?:if|who|when|whether|means|qualif\w+|eligib\w+|either|one of|any of|following (?:criteria|conditions))\b[^.]*[:—]\s*$/i;

/** Records and products described by the span of years they come from. */
const DATA_SPAN = /\b(?:histor(?:y|ies)|data|catch|landings?|interest|base period|issue dates?|editions?|revisions?|names|records?|documented|earned|accrued|period|deliver(?:y|ed)|assigned|registered|landed|bonds?)\b[^,;]{0,60}$/i;
/** "from 2009 …": the first date of a span written in the middle of a sentence. */
const SPAN_START = new RegExp(`(?:\\b(?:from|between|for)\\s+)?(?:${MONTH}\\s+)?(?:\\d{1,2},?\\s+)?(?:\\b\\d{4}|\\b${MONTH}(?:\\s+\\d{1,2})?),?\\s+$`);
const IN_FORCE = /\b(?:effective|appl(?:y|ies)|applicable|in effect|in force|enforced|(?:is|are|be|remains?) (?:\w+ )?(?:valid|used|available|closed|open|prohibited))\b[^;]{0,60}$/i;

/** "shall pay an increased tax for the period January 1, 1988, through June 30, 1988" */
const PAYS_FOR = /\b(?:shall|must) pay\b[^.;]{0,80}\bfor the period\s+$/i;

/** A main rule goes on and only an exception or a starting point carries the date. */
const EXCEPTION = /\b(?:except(?: that| for| where| when)|provided,? (?:(?:however,? )?that\b|(?=until\b|through\b|before\b))|beginning with|commencing (?:with|on)|starting with)\b[^;]*$/i;

/** Words that turn a clause into a test of who or what is covered. */
const SORTS = /\b(?:that|which|who|whose|if|when|where|unless|having|with respect to|considered as|including|evidence of|history of)\b/i;

/** Things that come and go with the calendar: once the time is past, no further one can arise. */
const PASSING = /\b(?:enrollment periods?|(?:taxable|tax|plan|performance|fiscal|calendar|award|crop|reporting|payment|policy|program|school|benefit|contract|rate|water|control|licensing) (?:years?|periods?)|cost reporting periods?|months?|quarters?|payments?|benefits|services|discharges|gifts?|valuation date|returns?|reports?|statements?|notices?|tests?|testing|training|expenditures|refunds?|distributions?|representations|purchases|prospectus(?:es)?|premiums?|dividends|amendments?|redeterminations|elections?)\b/i;
/** Things that outlast the day they began, so a date only sorts them into groups. */
const LASTING = /\b(?:vessels?|ships?|aircraft|airplanes?|buildings?|plants?|structures?|facilit(?:y|ies)|equipment|engines?|motors?|vehicles?|mines?|wells?|property|assets?|loans?|bonds?|debts?|obligations?|contracts?(?! (?:years?|periods?))|leases?|permits?|licen[sc]\w*|employees?|employed|hired|appoint\w*|persons? who|individuals? who|who (?:was|were|is|are|has|had|made)|which (?:was|were|had)|elections? (?:was |were )?made|accumulated|hospital begins|claims?|applications?|petitions?|certifications?|awards?|transactions|transfers|purposes of|whether|last (?:taxable|fiscal) year|hospitals? (?:that|with|which)|most recent|services performed|cases on|anyone who|those who|veterans?|members? who|born|stock|partnerships?|constructed|installed|built|erected|manufactured|placed in service|acquired|established|carr(?:y|ied|yovers?)|grandfathered|status|installment|annuit(?:y|ies)|trusts? created|decedents?|dying|deaths?)\b/i;
/** The dated years feed a sum or an average, so the date is an ingredient and not an end. */
const INGREDIENT = /\b(?:included|excluded|disregarded|taken into account|computing|average)\b/;
const inPassingTime = (words: string) => PASSING.test(words) && !LASTING.test(words.replace(/\btransfers\b(?=[^;]*\bvaluation date\b)|\bfacility (?=services\b)/gi, ""));

const LEAD_IN = "(?:(?:However|Moreover|First|Further|In addition|Notwithstanding [^,;]{0,80}|Except as [^,;]{0,80}|For fees due [^,;]{0,80}),\\s+)?";
const BEFORE = "(?:on or before|before|prior to|through|until|ending (?:on or )?before)";
/** "For taxable years beginning before", "With respect to notices received prior to": the opening clause confines all that follows. */
const OPENS_CONFINED = new RegExp(`^${LEAD_IN}(?:For|In|With respect to|In the case of|As to)\\s+([^;:]{0,170}?)\\b${BEFORE}\\s+$`, "i");
/** "Amounts deductible in taxable years beginning before D may be …" */
const YEARS_BEFORE = new RegExp(`^[^;]{0,170}\\b(?:taxable|plan|fiscal|cost reporting|reporting|performance) (?:years?|periods?) (?:beginning|ending|that beg[ai]n) ${BEFORE}\\s+$`, "i");
/** "For performance year 2020," */
const OPENS_YEAR = new RegExp(`^${LEAD_IN}For (?:[\\w()-]+ ){0,6}?(?:taxable|tax|plan|performance|payment|program|award|crop|reporting|cost reporting|school|contract|rate) (?:years?|periods?)\\s+$`, "i");
/** The first date of a span closed on both sides: "after April 30, 1999, and before May 1, 2009". */
const SPAN_FROM = /\b(?:after|on or after|on and after|from|between|commencing(?: on)?|during the period(?: from| beginning(?: on)?)?|the period(?: from| beginning(?: on)?)?|during the (?:calendar )?quarter beginning(?: on)?)\s+$/i;
const SPAN_TO = new RegExp(`^,?\\s*(?:and|but)?,?\\s*(?:${BEFORE}|no later than|not later than|to|and|ending(?: on)?|and ending(?: on)?|and until|and through)\\s+$`, "i");
/** "This section applies to …", "Paragraphs (g)(1) through (4) apply …" */
const SELF_APPLIES = new RegExp(`^(?:The (?:provisions|rules|terms) of )?(?:This|These|Paragraphs?)\\s+[^.;]{0,120}?\\b(?:appl(?:y|ies)|(?:is|are|shall be) (?:effective|applicable))\\b([^.;]{0,200})$`, "i");
const SELF_LAPSES = /\b(?:this|these)\s+(?:\w+\s+)?(?:section|paragraph|subpart|part|provisions?)\b[^.;]{0,60}\b(?:will|shall) no longer (?:be in effect|apply|be applied|be effective)(?: as of| after| on(?: or after)?| beginning)?\s+$/i;

/** One act that, once done, is done. Longer than the list for dates after the verb, because the verb stands right beside the duty. */
const SINGLE_ACT = "(?:submit(?:ted)?|filed?|dispose of|report|publish|notify|register|elect|evaluate|(?:further )?revise|be (?:revised|amended|retired)|amend|correct|certify|adopt|revoke|contact|terminate|review|prepare|complete|designate|determine|conduct|apply for|request|send|mail|issue|enroll|propose|record|calculate|allocate|declare|sign|be (?:removed|submitted|completed|filed|received|reported|disposed of)|(?:provide|deliver|give) [^;]{0,60}?\\b(?:notice|notification|documentation|report|plan|statement|list|copy|copies|certification))";
/** "By D, Ohio shall amend …", "Within 60 days of D, each agency shall publish …" */
const DEADLINE_FIRST = /^(?:by|by no later than|by not later than|no later than|not later than|on or before|within (?:\d+|one|two|three|six) (?:calendar |business |working )?(?:day|month|year)s? (?:of|after))\s+$/i;
const THEN_ACT = new RegExp(`^,?\\s+(?!(?:and|or|for each)\\b)[^;]{0,260}?\\b(?:must|shall|will|should)\\s+(?:\\w+ly\\s+)?${SINGLE_ACT}\\b`, "i");
/** "must provide initial notice within 60 calendar days after D" */
/** "6 months after D" */
const COUNTED_FROM = /\b(\d+|one|two|three|six) (?:calendar |business |working )?(day|month|year)s? (?:of|after|from|following)\s+$/i;
const WITHIN_DAYS = /\b(?:within|no later than|not later than) (\d+|one|two|three|six) (?:calendar |business |working )?(day|month|year)s? (?:of|after|from|following)\s+$/i;
const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, six: 6 };
const ACT_WITHIN = new RegExp(`\\b(?:must|shall|will|should|(?:is|are) required to)(?: be(?= filed| submitted))?\\s+(?:\\w+ly\\s+)?${SINGLE_ACT}\\b[^;]{0,260}$`, "i");
/** "The agency shall, by D, evaluate …" */
const DUTY_OPEN = /\b(?:must|shall|will|should),\s+(?:by|prior to|before|no later than|not later than|on or before|within \d+ (?:calendar |business )?days (?:of|after))\s+$/i;
const ACT_NEXT = new RegExp(`^,\\s+(?:\\w+ly\\s+)?${SINGLE_ACT}\\b`, "i");

/** "For awards in process prior to D, but not made before that date": nothing can still be in process from before D. */
const IN_PROCESS = new RegExp(`^${LEAD_IN}for (?:awards|commitments|contracts|grants)\\b[^;]{0,60}\\bin process ${BEFORE}\\s+(?:the\\s+)?$`, "i");
/** "may until D elect" */
const MAY_UNTIL = /\bmay,? (?:until|through)\s+$/i;
/** "During the period ending on D, an alien may …" */
const OPENS_PERIOD_ENDING = new RegExp(`^${LEAD_IN}(?:for|during) the period ending(?: on)?\\s+$`, "i");
/** "is required until D", "are exempted from the provisions of this section until D" */
const HOLDS_UNTIL = /\b(?:is|are) (?:required|permitted|allowed|exempt(?:ed)?(?: from [^;,]{0,80})?) (?:until|through)\s+$/i;
/** Acts done once that are too common in other senses to look for loosely; here the date must close the duty. */
const DONE_ONCE_BY = /\b(?:must|shall) (?:obtain|pay|commence|collect|dispose of|have your [^;,]{0,60}\b(?:updated|submitted))\b(?![^;]*\b(?:each|every|annual\w*|if|when|unless)\b)[^;]{0,200}?\b(?:by|no later than|not later than)\s+$/i;
/** "This paragraph applies for calendar years 2014 through 2018." */
const SELF_COVERS = /^(?:This|These)\s+[^.;]{0,60}?\bappl(?:y|ies)(?: only)? (?:for|to|in|during)\s+$/i;
/** "the reporting period is any continuous 90-day period within CY 2019" */
const REPORTING_PERIOD_IS = /\b(?:reporting|performance) period is\b[^;]{0,80}\b(?:within|in|during)\s+$/i;
/** "is not required to … until D", "does not apply to … until D": the relief is over. */
const RELIEF_UNTIL = /\b(?:(?:does|do) not (?:have|need) to|need not|(?:shall|will) not apply(?= to\b)|(?:is|are|will be|shall be) not (?:required|subject)|will not be required|may (?:delay|continue to)|(?:does|do) not apply(?= to\b| until\s+$))\b[^.;]{0,220}\b(?:until|through|no later than)\s+$/i;
const RELIEF_CLOSES = /^\s*(?:[.;]|$)|^\s+(?:to|for)\s[^.;]{0,160}(?:[.;]|$)/;
/** "Except for transportation by aircraft and until D, …", "If you started before X, then until D, you must …" */
const UNTIL_WITHIN = /^(?:Except (?:for|as|when)|If)\b[^.;]{0,140}?(?:,| and),?\s+(?:then,?\s+)?until\s+$/i;
const EACH_YEAR_THROUGH = /^By [A-Z][a-z]+ \d{1,2} of each year from (?:19|20)\d\d (?:through|to)\s+$/;
/** "Submit the initial report no later than D." */
const IMPERATIVE_BY = /^(?:Submit|File|Send|Mail|Notify|Register|Report)\b(?![^;]*\b(?:for|each|every|annual\w*|if)\b)[^;]{0,160}\b(?:by|no later than|not later than|on or before)\s+$/;
/** "For the control period in 2017, 2018, or 2019, the Administrator will …" */
const CONTROL_YEARS = /^For (?:the |each )?(?:\w+ )?periods? (?:in|during)\s+$/;
/** "will consider the application to be timely filed if it is received on or before D" */
const TIMELY_IF = new RegExp(`\\btimely(?: filed)? if (?:it is |they are )?(?:received|postmarked|filed)\\b[^;]{0,60}?\\b${BY}$`, "i");
/** "Each applicant that submits an application between D1 and D2 shall …" */
const SEEKS_BETWEEN = /^Each \w+ (?:that|who) (?:submits?|files?) [^;,]{0,120}\bbetween\s+$/;
/** "When issuing a permit to a person prior to D, a State must …" */
const WHEN_BEFORE = /^When \w+ing\b[^;,]{0,120}\b(?:prior to|before)\s+$/;
/** "Phased-in net worth requirements for 2010 and 2011—" */
const HEADS_YEARS = /^[A-Z][^.;:]{0,60}\b(?:requirements?|rules?|rates?|limits?|procedures?|provisions?|schedules?) for\s+$/;
/** "On or before D, for each existing source, you must …": the rule for the time before a change. */
const RULE_BEFORE = /^(?:For (?:affected|existing|new) sources?,? (?:before|prior to)|On (?:or|and) before|Before|Prior to)\s+$/;
const FOR_A_CLASS = /^,\s+(?:for (?:each|any|all|affected|existing)|if you)\b/;
const CLASS_FIRST = /^For (?:affected|existing|new) sources?\b/;
/** "… may exclude the measures in 2015." */
const ACTS_IN_YEAR = /\b(?:must|shall|may|will)\b([^;]*)\b(?:in|for|during)(?: the (?:control period|\w+ year) (?:in|for))? (?:(?:program|plan|performance|payment|crop|calendar|fiscal) year )?$/;
const DATES_A_THING = /\bnot\b|\b(?!(?:need|proposed|required|permitted|specified|described|listed|provided)\b)(?:\w+ed|built|made|born|held|price|index|rates?|data|costs?|amounts?|levels?|values?|based|base|begin\w*|commence\w*|start\w*|first|evidence|proof|was|as if|between|average|baseline|after|before|since|which|that were)\b[^,]*$/i;
/** "the following fees apply in 2020" */
const FEES_IN_YEAR = /\bthe following (?:\w+ ){1,3}apply (?:in|for|during)\s+$/i;
/** "will not be held out of compliance … prior to D" */
const SPARED_BEFORE = /\b(?:shall|will) not be (?:held|considered|deemed) (?:to be )?(?:out of compliance|in violation|noncompliant)\b[^;]{0,120}\b(?:prior to|before|until)\s+$/i;
/** "will levy assessments from D1 through D2" */
const LEVIES_FROM = /\b(?:must|shall|will|may) (?:levy|collect|pay|charge|assess|make payments)\b[^;,]{0,80}\b(?:from|between)\s+$/i;
/** "markers shall be placed before D", "You must shut down no later than D" */
const DONE_BEFORE = new RegExp(`(?:\\b(?:must|shall) (?:be (?:placed(?: in service)?|made accessible|installed|demonstrated|revised)|shut down)|\\b(?:program|rules?|plan) must be modified) ${BY}$`, "i");
const PROVIDED_FILED = new RegExp(`\\bprovided that (?:the|such|an?) (?:application|request|claim|election|petition|notice) is (?:submitted|filed|received|made) ${BY}$`, "i");
/** "available only for expenditures incurred on or before D" */
const ONLY_INCURRED = /\bavailable only for (?:\w+ ){1,3}(?:incurred|made|furnished) (?:on or before|before|prior to|through)\s+$/i;
/** "For the year 2006, 23 percent of …" */
const FOR_THE_YEAR = /^For the year $/;
/** "For claims made on or after D1, but before D2, the maximum penalty …" */
const PAPERS_MADE = /^For (?:claims|statements|notices|requests)\b[^;,]{0,60}\b(?:made|filed|submitted|received|assessed)\s+(?:on or after|after|from|between)\s+$/;
/** "No field office will close before D" */
const NONE_BEFORE = /^No\b(?![^;]*\b(?:that|which|who|unless|until|\w+ed)\b)[^;,]{0,80}\b(?:will|shall|may) \w+ before\s+$/;
/** "During the period from D1, through D2, a manufacturer may …" */
const DURING_FROM = /^(?:During|For [^,;]{1,40}, comprising) the (?:period|(?:calendar )?quarter|months?) (?:from|beginning(?: on)?)\s+$/;
/** "shall remain segregated through D, from …" */
const REMAINS_THROUGH = /\b(?:shall|will) remain (?:\w+ ){1,3}(?:through|until)\s+$/i;
/** "must conduct the first performance test before D" */
const FIRST_TEST = new RegExp(`\\b(?:must|shall) (?:conduct|complete|submit|perform) (?:the|an|its|your|their) (?:first|initial) [^;,]{0,80}?\\b${BY}$`, "i");
/** "is required to meet with its employees by D", "must reassess a segment by no later than D" */
const MEETS_BY = new RegExp(`\\b(?:must|shall|(?:is|are) required to) (?:meet with|reassess|amend) [^;]{0,160}?\\b${BY}$`, "i");
/** "shall develop, within six months of D, a transition plan" */
const ACTS_WITHIN = /\b(?:must|shall|will) \w+, within (?:\d+|one|two|three|six) (?:calendar |business )?(?:day|month|year)s? (?:of|after)\s+$/i;
/** "during the marketing year beginning on D": the end is a year on. */
const YEAR_BEGINS = /\b(?:during|for) (?:the|an?) (?:marketing|crop|plan|policy|fiscal|school|program) year beginning (?:on|in(?: the)?)\s+$/i;
const HAVE_UNTIL = /\bha(?:s|ve) until\s+$/i;
const TO_COMPLY = /^,? to (?:comply|be in compliance|achieve compliance)\b/;
/** "Completion of the first exercise must occur on or before D", "Contracts may be entered into not later than D" */
const HAPPENS_BY = new RegExp(`\\bmust (?:occur|take place|be (?:completed|made|finished)) ${BY}$|\\bmay be (?:entered into|made|submitted|filed|requested) (?:no|not) later than\\s+$`, "i");
/** "must submit an application between D1, and D2" */
const ACT_BETWEEN = new RegExp(`\\b(?:must|shall|may)\\s+(?:\\w+ly\\s+)?${SINGLE_ACT}\\b(?![^;]*\\b(?:which|that|who|proof|birth|showing)\\b)[^;]{0,200}\\bbetween\\s+$`, "i");
/** A yearly production share: "manufactured on or after D1, and before D2, the number of vehicles … must" */
const SHARE_OF_OUTPUT = /^,?\s+(?:the|a) (?:number|amount|percentage) of\b(?:[^.;]|\.(?=\d))*\b(?:must|shall)\b/;
/** The sentence that opens a schedule of due dates. */
const OPENS_SCHEDULE = new RegExp(`\\b(?:must|shall|will|should)\\s+(?:\\w+ly\\s+)?${SINGLE_ACT}\\b[^.;]*\\b(?:schedule|dates?|deadlines?|as follows)\\b[^.;]*[:—]\\s*$`, "i");
const PAID_FOR_YEARS = /\bmay receive (?:such |the )?(?:\w+ )?payments? for\s+$/i;

function classifyShape(d: DateMention, all: DateMention[], body: string, enclosing: string): FindingKind | null {
	const before = body.slice(0, d.startOffset);
	const after = body.slice(d.endOffset);
	const year = /year$/.test(d.kind);
	const spanStart = all.find((o) => o.endOffset <= d.startOffset && SPAN_FROM.test(body.slice(0, o.startOffset)) && SPAN_TO.test(body.slice(o.endOffset, d.startOffset)));
	if (RELIEF_UNTIL.test(before) && !/\b(?:must|shall)\b[^;]*\bexcept that\b/.test(before) && RELIEF_CLOSES.test(after)) return "window";
	if (UNTIL_WITHIN.test(before) && rulesAfter(after)) return "window";
	if (EACH_YEAR_THROUGH.test(before) && rulesAfter(after)) return "window";
	if (/^For\s[^,;]{0,100}$/.test(before) && /^ only,/.test(after) && rulesAfter(after)) return "window";
	if (spanStart && SHARE_OF_OUTPUT.test(after)) return "window";
	if (spanStart && ACT_BETWEEN.test(body.slice(0, spanStart.startOffset)) && /^\s*[.,;]/.test(after)) return "deadline";
	if (IMPERATIVE_BY.test(before) && closes(after)) return "deadline";
	if (year && CONTROL_YEARS.test(before) && rulesAfter(after)) return "period";
	const opening = body.slice(0, spanStart?.startOffset ?? 0);
	if (RULE_BEFORE.test(before) && (FOR_A_CLASS.test(after) || CLASS_FIRST.test(before)) && rulesAfter(after)) return "window";
	const yearly = (o: DateMention) => /year$|^season$/.test(o.kind);
	if (yearly(d) && closes(after) && all.every(yearly) && !EXCEPTION.test(before) && !/\bfirst\b/.test(before) && !DATES_A_THING.test((ACTS_IN_YEAR.exec(before)?.[1] ?? "made").replace(/^\s+be \w+ed\b/, ""))) return "period";
	if (year && /^For the $/.test(before) && /^ (?:accident|plan|tax|taxable|policy|benefit) years?\b/.test(after) && rulesAfter(after)) return "period";
	if (year && (FEES_IN_YEAR.test(before) || (FOR_THE_YEAR.test(before) && /^, \d/.test(after)))) return "period";
	if (SPARED_BEFORE.test(before) || (ONLY_INCURRED.test(before) && /^\s*[.,;]/.test(after)) || (NONE_BEFORE.test(before) && closes(after)) || (REMAINS_THROUGH.test(before) && /^,? (?:from|to)\b/.test(after))) return "window";
	if (spanStart && (LEVIES_FROM.test(opening) || ((PAPERS_MADE.test(opening) || DURING_FROM.test(opening)) && rulesAfter(after)))) return "window";
	if ((DONE_BEFORE.test(before) || PROVIDED_FILED.test(before)) && closes(after)) return "deadline";
	if ((FIRST_TEST.test(before) || MEETS_BY.test(before)) && /^\s*[.,;]/.test(after)) return "deadline";
	if ((/\b(?:must|shall|will|should),\s+within\b/.test(before) && WITHIN_DAYS.test(before) && /^\s*[:—]/.test(after)) || (ACTS_WITHIN.test(before) && /^, (?:an?|the|its) /.test(after))) return "deadline";
	if (/^By [^;]{0,140}\d{4}(?:,? and| or, with regard to [^;]{1,110},)\s+$/.test(before) && THEN_ACT.test(after)) return "deadline";
	if (/\b(?:enforceable|effective|valid|in effect) up to and including\s+$/.test(before) && closes(after)) return "window";
	if (/\b(?:term|period|extension) not to (?:exceed|extend beyond)\s+$/.test(before)) return "window";
	if (YEAR_BEGINS.test(before) && rulesAfter(after)) return "period";
	if (yearly(d) && all.every(yearly) && closes(after) && /\b(?:only apply|appl(?:y|ies) only) to\b[^;]*\b(?:in|for|during)\s+$/.test(before)) return "period";
	if (d.kind === "year" && /^During\s+$/.test(before) && /^,/.test(after) && rulesAfter(after)) return "period";
	if (SEEKS_BETWEEN.test(body.slice(0, spanStart?.startOffset ?? 0)) && /^,?\s+(?:must|shall)\b/.test(after)) return "window";
	if (WHEN_BEFORE.test(before) && rulesAfter(after)) return "window";
	if (/\bmay\b[^.;]*\bonly (?:in|for|during) (?:the )?$/.test(before) && /^ model years?\b/.test(after) && all.every((o) => o.kind === "year")) return "period";
	if (year && HEADS_YEARS.test(before) && /^—/.test(after)) return "window";
	if ((HAVE_UNTIL.test(before) && !/\bexcept for\b/.test(before) && !TO_COMPLY.test(after)) || TIMELY_IF.test(before) || (HAPPENS_BY.test(before) && closes(after))) return "deadline";
	if (body.length < 160 && closes(after) && COUNTED_FROM.test(before) && !MODAL.test(before) && OPENS_SCHEDULE.test(enclosing)) return "deadline";
	if (IN_PROCESS.test(before) && /\bshall\b/.test(after)) return "window";
	if (MAY_UNTIL.test(before) && /^,?\s+[a-z]/.test(after)) return "window";
	if (OPENS_PERIOD_ENDING.test(before) && rulesAfter(after)) return "window";
	if (HOLDS_UNTIL.test(before) && !EXCEPTION.test(before) && closes(after)) return "window";
	if (DONE_ONCE_BY.test(before) && /^\s*[.,;]/.test(after)) return "deadline";
	if (year && SELF_COVERS.test(before) && closes(after)) return "period";
	if (year && (REPORTING_PERIOD_IS.test(before) || (PAID_FOR_YEARS.test(before) && closes(after)))) return "period";
	if (d.kind === "year" && /^In\s+$/.test(before) && /^,(?:(?!\b\w+ed (?:the|an?|its|official|final|new)\b)[^;]){0,120}\b(?:must|shall|may|(?:is|are) required to)\b/.test(after)) return "period";
	return null;
}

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

/** "For the period from D1", "a bank may, from D1": the span limits the rule itself; otherwise the thing dated must be one that passes. */
function spanConfines(before: string): boolean {
	return new RegExp(`^${LEAD_IN}(?:on or after|on and after|after|from|between|beginning on|commencing(?: on)?)\\s+$`, "i").test(before) || /^(?:[A-Z][\w ]{0,20}, )?(?:For|During|In) (?:the|each) period (?:from |of |beginning (?:on )?)?$/.test(before) || /\b(?:must|shall|may|will),\s+(?:from|between)\s+$/i.test(before) || inPassingTime(before.slice(-170));
}

/** Both ends of the span are written, and what falls in it cannot arise again. */
function closesConfinedSpan(body: string, d: DateMention, all: DateMention[]): boolean {
	return all.some((o) => o.endOffset <= d.startOffset && SPAN_FROM.test(body.slice(0, o.startOffset)) && SPAN_TO.test(body.slice(o.endOffset, d.startOffset)) && spanConfines(body.slice(0, o.startOffset)));
}

const closes = (after: string) => /^\s*(?:[.;]|$)/.test(after);

/** Another date opens a span nobody closes ("and for years beginning after 1966"), so the sentence goes on. */
function reopens(body: string, all: DateMention[]): boolean {
	return all.some((o, i) => /(?<!\b(?:days?|months?|years?) )\b(?:after|on or after|on and after|beginning(?: on| in)?|starting(?: on| in)?)\s+$/i.test(body.slice(Math.max(0, o.startOffset - 30), o.startOffset))
		&& !(all[i + 1] && SPAN_TO.test(body.slice(o.endOffset, all[i + 1].startOffset))));
}

function classifyConfined(body: string, d: DateMention, all: DateMention[], before: string, after: string, enclosing: string): FindingKind | null {
	if (SELF_LAPSES.test(before)) return "self-expiry";
	const shape = classifyShape(d, all, body, enclosing);
	if (shape) return shape;
	if (reopens(body, all) || /\bprovided that\b|\bin its entirety\b|\bin no event\b/.test(body)) return null;
	const applies = SELF_APPLIES.exec(before);
	if (applies && closes(after) && new RegExp(`\\b${BEFORE}\\s+$`, "i").test(before)) {
		const words = applies[1];
		if (!LASTING.test(words.replace(/\bfacility (?=services\b)/gi, "")) && !/\bnot\b/.test(before) && (PASSING.test(words) || /^\s*(?:only\s+)?(?:on and after|after|on or after|before|until|through|from|for the period|during)\b/.test(words))) return "self-expiry";
	}
	if (LEADS_ELSEWHERE.test(after.slice(0, 120)) || LEADS_ELSEWHERE.test(before) || INGREDIENT.test(after.slice(0, 160))) return null;
	const opens = OPENS_CONFINED.exec(before);
	// "For taxable years beginning before D1, and for taxable years … before D2": the second span ends it.
	const goesOn = /^,?\s+and (?:for\b|(?:taxable|plan|fiscal|cost reporting) (?:years?|periods?)\b)/.test(after) && all.some((o) => o.startOffset > d.startOffset);
	const tellsStory = /\b(?:circumstance|event) that\b|,\s+(?:the|an?|each)\s+(?:\w+\s+){1,3}$/.test(opens?.[1] ?? "") || /,\s+(?:the|an?|each) (?:\w+ ){1,3}\w+ed\b/.test(opens?.[1] ?? "");
	if (opens && !goesOn && !tellsStory && inPassingTime(opens[1]) && rulesAfter(after)) return "window";
	if (closesConfinedSpan(body, d, all) && !/^If (?:you|the|an?) (?:\w+ ){0,3}?\w+ed\b/.test(before) && !/\b(?:unpaid|outstanding)\b/.test(after) && !EXCEPTION.test(before) && (rulesAfter(after) || /\b(?:must|shall|may|will),\s+(?:from|between)\s[^;]*$/i.test(before) || (closes(after) && /\b(?:must|shall|may|will|appl(?:y|ies)|(?:is|are) (?:not )?(?:applied|available|limited|subject))\b/.test(before) && !/\b(?:had|show\w*|evidence)\b/.test(before)))) return "window";
	if (YEARS_BEFORE.test(before) && !LASTING.test(before) && /^,?\s+(?:must|shall|may|will|is|are)\b/.test(after)) return "window";
	if (/year$/.test(d.kind) && !all.some((o) => o.kind === "day") && OPENS_YEAR.test(before) && /^,/.test(after) && (rulesAfter(after) || /^,[^;.]{0,60}\bremains\b/.test(after))) return "period";
	if ((d.kind === "calendar-year" || d.kind === "fiscal-year" || d.kind === "season") && /^[^;]{0,160}\bfor (?:the )?$/i.test(before) && !/\b(?:index|baseline|base)\b/i.test(before) && /^\s+(?:is|are|shall be|will be)\b(?! the (?:base|basis|baseline)\b)/.test(after)) return "period";
	if (d.kind === "fiscal-year" && /^The\s+$/.test(before) && /^[^;]{0,160}\b(?:is|are|shall be|will be)\s+(?:\$|\d)/.test(after)) return "period";
	if (d.kind === "day" && /\b(?:must|shall) be (?:filed|submitted|received|postmarked)\b[^;]{0,60}\bon\s+$/i.test(before) && closes(after)) return "deadline";
	if (new RegExp(`^${LEAD_IN}(?:until|through|before|prior to)\\s+$`, "i").test(before) && rulesAfter(after)) return "window";
	if (EXCEPTION.test(before)) return null;
	if (/\b(?:no|not) later than\s+$/i.test(before) && ((DEADLINE.test(before) && !KEEPS_PROVIDING.test(before) && !/\bmust have been\b/.test(before)) || /\bmay (?:be (?:submitted|filed|made)|submit|file|apply|request|elect)\b[^;]{0,90}$/i.test(before))) return "deadline";
	if ((BY_SENDING.test(before) && /\b(?:must|shall|may|should)\b/.test(before) && !/\b(?:beginning|ending|made|issued|filed|paid)\s+(?:on or )?before\s+$/i.test(before)) || (WITHIN_DAYS.test(before) && ACT_WITHIN.test(before))) return "deadline";
	if (DEADLINE_FIRST.test(before) && THEN_ACT.test(after) && !/\b(?:adopt|establish|implement|develop) and (?:maintain|comply)\b/.test(after)) return "deadline";
	if (DUTY_OPEN.test(before) && ACT_NEXT.test(after)) return "deadline";
	return null;
}

function closesWindow(before: string, after: string): boolean {
	if (!WINDOW_CLOSE.test(before) || !/^\s*(?:[.,;:)]|$)/.test(after)) return false;
	if (!/\b(?:may|must|shall|will|need not|can)\b[^;]*$/.test(before)) return false;
	const lead = before.replace(WINDOW_CLOSE, "");
	if (/\bexcept\b/i.test(before)) return false;
	if (SPAN_START.test(lead)) return IN_FORCE.test(lead) && !DATA_SPAN.test(lead.replace(SPAN_START, ""));
	return /\buntil\s/i.test(before.slice(lead.length)) || /\bextend\b[^;]*$/.test(lead) || !DATA_SPAN.test(lead);
}

/** "by October 1, 1984, or within 90 days of having imports": the second half of the deadline never closes. */
function hasLivingHalf(after: string): boolean {
	const wait = /^(?:[^.;]{0,160}?\b(?:or|and),?\s+(?:[^.;,]{0,140},\s+(?:(?:19|20)\d\d,\s+)?)?|,\s+)(?:within |at least |(?:no|not) later than )?(?:\d+|one|two|three|six|thirty|sixty|ninety) (?:calendar |business |working )?(?:day|month|year)s? (?:after|of|before|prior to|from|following)\s+(\w+)/i.exec(after);
	return wait !== null && !new RegExp(`^${MONTH}$`).test(wait[1]);
}

/** The date is the reason or the aim of the duty, not its end. */
const GIVES_REASON = /\b(?:because|to ensure that|infeasible)\b[^;]*$/i;

/** "at least 30 days prior to starting, or in the case of any program in place before D1, not later than D": the first half stays live. */
const LIVING_FIRST_HALF = /\b(?:within|at least) (?:\d+|\w+) (?:calendar |business |working )?(?:day|month)s? (?:after|of|before|prior to|from|following) (?:the |its |an? )?[a-z][^;]*,\s+or\b[^;]*$/;
/** The date is when a lasting duty begins, or part of what a document was found to show. */
const STARTS_LASTING_DUTY = /\b(?:must|shall) (?:\w+ly )?comply with\b(?![^;]*\b(?:submit|file|notify)\b)|\bto be operational\b|\bdemonstrates? that\b/;
/** "until D1, or under § 141.853 beginning D2" */
const OPENS_NEXT_RULE = new RegExp(`^,?\\s+(?:and|or)\\b(?:[^.;]|\\.(?=\\d)){0,80}\\b(?:beginning|starting|effective)(?: on)?\\s+${MONTH}\\s`);
/** The date sorts past facts for a decision still to be made. */
const SORTS_PAST = /\bwill consider the (?:level|amount|extent|nature)\b|\b(?:was|were) not required to\b|\bnet operating loss(?:es)?\b|^More than [\w.]+ percent of\b|\bcalendar quarter covering\b|\bbased on an? cost reporting\b|\bopen enrollment period that began\b|\bis required (?:by|on)\b[^;]*\bnot required\b|^For (?:any|an?|each|the) (?:\w+ ){1,3}(?:that|who|which) (?:\w+ed|had|was|were)\b|^If an? (?:[\w-]+ )*period [^,;]*\bbegins after\b|\badjustments\b[^;]*\bgifts\b|\bgranted under [^,;]{1,60} during the period from\b|\bif the \w+ was an?\b[^;]*\bthrough\s+$|\bis required as of\b[^;]*$|\binitiated (?:on or )?before\s+$|\bnot apply\b[^.;]*\bnot apply\b/;

/** "Use the listed values; for a new turbine, that value may be used until D": the first clause goes on. */
function hasLivingClause(before: string): boolean {
	const clause = before.slice(0, Math.max(0, before.lastIndexOf(";")));
	return /\b(?:must|shall|may|[Uu]se)\b/.test(clause) && !/\b(?:19|20)\d\d\b/.test(clause);
}

function classify(body: string, d: DateMention, all: DateMention[], enclosing: string): FindingKind | null {
	const before = body.slice(0, d.startOffset);
	const after = body.slice(d.endOffset);
	const readByItself = !outlivesDate(body, d, all, before, after) && !CONDITION_LIST.test(enclosing) && !reopens(body, all);
	const kind = classifyDate(body, d, all, enclosing) ?? (readByItself ? classifyClause(body, d, all) : null);
	if ((kind === "deadline" || kind === "promise") && (hasLivingHalf(after) || LIVING_FIRST_HALF.test(before) || GIVES_REASON.test(before) || STARTS_LASTING_DUTY.test(before) || /\b(?:occurring|arising) (?:prior to|before)\s+$/.test(before) || /\bmust maintain\b/.test(before) || /\betc\.?$|^,? or (?:on or )?before \w+ing\b|^, or as (?:specified|provided) in\b/.test(after))) return null;
	if (kind === "self-expiry" ? /\badjustments\b[^;]*\bgifts\b|\boptions granted\b|\band which (?:will|would) expire\b/.test(before) : SORTS_PAST.test(before)) return null;
	if (kind === "period" && (/^,?\s*(?:through|to)\s+(?:19|20)\d\d/.test(after) || /\bfor (?:FY|fiscal year) (?:19|20)\d\d\b/.test(after) || /^This (?:section|part|subpart) (?:prescribes|describes|establishes)\b/.test(body))) return null;
	if ((kind === "window" || kind === "period") && (OPENS_NEXT_RULE.test(after) || /^,? and until\s+(?![A-Z][a-z]+ \d)/.test(after) || /\bgross estate\b|^,? (?:more|less|fewer) than [\w.]+ percent of\b/.test(after) || hasLivingClause(before) || /^,? with respect to an? (?:\w+ ){0,3}(?:account|group|property)\b/.test(after) || /\bis (?:not )?(?:approved|disapproved)\.$/.test(after))) return null;
	return kind;
}

function namesLaterRule(d: DateMention, all: DateMention[], before: string, after: string): boolean {
	if (/\b(?:amendment|revision) (?:changes|extends|revises)\b/i.test(before)) return true;
	// "Prior to D1, for one group, and prior to D2, for another": the first date does not end the sentence.
	if (/^,? for\b[^.;]{0,140}\band (?:prior to|until|before)\s/.test(after) && WINDOW_OPEN.test(before.replace(/^However, /, "")) && all.some((o) => o.end > d.end)) return true;
	// "until 2019 …, and after January 1, 2020, …": the sentence as a whole still sets a live rule.
	return TAKES_OVER.test(after) || /^,?\s*after which\b/.test(after);
}

/** The date is an aside, or the sentence says what follows once it has passed. */
function returnsToDate(body: string, d: DateMention, after: string): boolean {
	return inParentheses(body, d) || /^[^;]{0,200}?\b(?:after|beginning|since)\s+(?:that date|such date)\b/i.test(after) || new RegExp(`\\b(?:after|beginning(?: on)?|on and after)\\s+${escape(d.text)}`, "i").test(after);
}

const outlivesDate = (body: string, d: DateMention, all: DateMention[], before: string, after: string) => namesLaterRule(d, all, before, after) || returnsToDate(body, d, after);

function classifyDate(body: string, d: DateMention, all: DateMention[], enclosing: string): FindingKind | null {
	const before = body.slice(0, d.startOffset);
	const after = body.slice(d.endOffset);

	if (namesLaterRule(d, all, before, after)) return null;
	if (closes(after) && !EXCEPTION.test(before) && (SELF_STOPS.test(before) || PROVISION_EXPIRES.test(before) || PAPERS_EXPIRE.test(before))) return "self-expiry";
	if (returnsToDate(body, d, after)) return null;
	if (closes(after) && endsPaidPeriod(body, d, all)) return "window";
	// Inside a list of conditions, only a sentence with its own time and its own rule is read by itself.
	const own = /^(?:For|During)\b(?! applications)/.test(body) && /^,/.test(after) && rulesAfter(after);
	const confined = CONDITION_LIST.test(enclosing) && !own ? null : classifyConfined(body, d, all, before, after, enclosing);
	if (confined) return confined;
	if (NOT_UNTIL.test(before) || PAST_EVENT.test(before)) return null;
	if (SELF_ENDS.test(before)) return "self-expiry";
	if (EXCEPTION.test(before)) return null;
	const sorts = CONDITION_LIST.test(enclosing);
	if (!sorts && WINDOW_OPEN.test(before) && (rulesAfter(after) || PAST_RULE.test(after))) return "window";
	if (!sorts && closesRange(body, d, all) && rulesAfter(after)) return "window";
	if (PERIOD_OPEN.test(before) && (d.kind === "fiscal-year" || d.kind === "season" || d.kind === "calendar-year") && !/^,?\s*(?:through|to|and|or)\s+(?:FY|CY|fiscal|calendar|\d{4})/i.test(after) && rulesAfter(after)) return "period";
	if (closesWindow(before, after)) return "window";
	// "shall be completed and a final report submitted": the second participle belongs to the duty.
	const single = before.replace(/(\b(?:must|shall)\b[^;]*)\b(?:and|or)\s+(?:an?|the)\s+(?:\w+\s+){1,3}(?:submitted|filed|sent)\b/, "$1");
	if (COHORT.test(single.replace(new RegExp(`\\b(?:until|through|${BY})\\s*$`, "i"), ""))) return null;
	if (!dateBelongsToDuty(before)) return null;
	// "The form must be filed each quarter; for 1984 it must be filed by …": the undated clause goes on.
	const clause = before.lastIndexOf(";");
	if (clause > 0 && MODAL.test(before.slice(0, clause)) && !all.some((o) => o !== d && o.endOffset <= clause && o.kind !== "year")) return null;
	if (PROMISE.test(before)) return "promise";
	if ((DEADLINE.test(before) || CHOICE_MADE.test(before)) && !/\b(?:considered|deemed) to have\b/.test(before) && (CHOICE_MADE.test(before) || !/\bmust have been\b/.test(before))) return "deadline";
	return null;
}

function isPeriodHeading(sentence: string, d: DateMention): boolean {
	const title = sentence.replace(DESIGNATORS, "");
	return title.length < 200 && sentence.slice(d.endOffset) === "." && !MODAL.test(title) && !/\b(?:was|were)\b/.test(title) && !NOT_A_HEADING.test(title) && (PERIOD_HEADING.test(sentence.slice(0, d.startOffset)) || /^(?:Prior to|Before|Through|Until)\s+$/.test(sentence.slice(0, d.startOffset).replace(DESIGNATORS, "")));
}

function later(day: string, n: number, unit: string): string {
	const d = new Date(`${day}T00:00:00Z`);
	if (unit === "day") d.setUTCDate(d.getUTCDate() + n);
	else d.setUTCMonth(d.getUTCMonth() + n * (unit === "year" ? 12 : 1));
	return d.toISOString().slice(0, 10);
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
		// Already quoted together with its heading.
		if (out.some((o) => o.offset + o.sentence.length > s.offset)) continue;
		if (s.text.endsWith("?") || STORY.test(s.text)) continue;
		const lead = OPENING.exec(s.text)?.[0].length ?? 0;
		const body = s.text.slice(lead);
		if (keepsGoing(s.text, body)) continue;
		const dates = findDates(body);
		if (dates.length === 0 || dates.some((d) => d.end >= asOf)) continue;
		for (const d of dates) {
			// "By January 31, 2024, 2025, and 2026": the day comes round again.
			if (insideQuotes(body, d) || (d.kind === "day" && /^,\s+(?:and |or )?(?:19|20)\d\d\b/.test(body.slice(d.endOffset)))) continue;
			const kind = classify(body, d, dates, context.at(-1) ?? "");
			if (!kind && s.offset === 0 && isPeriodHeading(body, d)) {
				const next = sentences[1];
				if (/^(?:\([^)\s]{1,5}\)\s*)*(?:Prior to|Before|Through|Until)\s/.test(s.text) && !(next && /\b(?:must|shall|may)\b/.test(next.text))) break;
				if (next && (LEADS_ELSEWHERE.test(next.text) || CONTINUES.test(next.text.replace(/\bunless\b/gi, "")))) break;
				const quote = next ? text.slice(0, next.offset + next.text.length) : s.text;
				out.push({ kind: "window", date: d.end, dateText: d.text, sentence: quote, offset: 0, why: `The passage covers only the time before or up to ${d.text}. That time has passed.` });
				break;
			}
			if (!kind) continue;
			// Returns for a tax year are still being filed for some time after it ends.
			if ((kind === "window" || kind === "period") && /\btaxable years?\b/i.test(body.slice(0, d.startOffset)) && later(d.end, 2, "year") > asOf) continue;
			const turns = kind === "period" && YEAR_BEGINS.test(body.slice(0, d.startOffset));
			const span = kind === "deadline" ? COUNTED_FROM.exec(body.slice(0, d.startOffset)) : null;
			const date = span ? later(d.end, NUMBER_WORDS[span[1].toLowerCase()] ?? Number(span[1]), span[2].toLowerCase()) : turns ? later(d.end, 1, "year") : d.end;
			if (date >= asOf) continue;
			const why = span ? `The passage sets a one-time deadline within ${span[1]} ${span[2]}${/^(?:1|one)$/i.test(span[1]) ? "" : "s"} of ${d.text}. That time has passed.` : reason[kind](d.text);
			out.push({ kind, date, dateText: d.text, sentence: s.text, offset: s.offset, why });
			break;
		}
	}
	return out;
}
