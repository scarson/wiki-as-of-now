// ABOUTME: Finds calendar dates and named periods in regulation text and resolves the last day each covers.
// ABOUTME: Deterministic; never reads the clock. Bare years count only after a time preposition.

export type DateKind = "day" | "month" | "fiscal-year" | "season" | "calendar-year" | "year";

export interface DateMention {
	text: string;
	kind: DateKind;
	/** Last calendar day the mention covers, ISO yyyy-mm-dd. */
	end: string;
	/** First calendar day the mention covers, ISO yyyy-mm-dd. */
	start: string;
	startOffset: number;
	endOffset: number;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH =
	"(January|February|March|April|May|June|July|August|September|October|November|December|" +
	"Jan\\.?|Feb\\.?|Mar\\.?|Apr\\.?|Jun\\.?|Jul\\.?|Aug\\.?|Sept?\\.?|Oct\\.?|Nov\\.?|Dec\\.?)";
const YEAR = "((?:19|20)\\d\\d)";
/** "2004", "2004 through 2008", "2004, 2005, and 2006", "2004-2008", "2004/2005". */
const YEAR_LIST = "(?:19|20)\\d\\d(?:(?:\\s*,\\s*(?:and\\s+|or\\s+)?|\\s*[-–/]\\s*|\\s+(?:and|or|through(?:\\s+and\\s+including)?|to|thru)\\s+)(?:19|20)\\d\\d)*";
const SEASON = "(?:crop|marketing|program|reinsurance|school|award|fishing|contract|academic)\\s+years?";

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const monthNumber = (s: string) => MONTHS.indexOf(s.slice(0, 3).toLowerCase()) + 1;
const yearsIn = (s: string) => (s.match(/(?:19|20)\d\d/g) ?? []).map(Number);

type Resolve = (m: RegExpExecArray) => { start: string; end: string } | null;

function day(y: number, m: number, d: number) {
	if (m < 1 || m > 12 || d < 1 || d > daysIn(y, m)) return null;
	return { start: iso(y, m, d), end: iso(y, m, d) };
}

function overYears(text: string, start: (y: number) => string, end: (y: number) => string) {
	const years = yearsIn(text);
	return { start: start(Math.min(...years)), end: end(Math.max(...years)) };
}

const fiscal: Resolve = (m) => overYears(m[0], (y) => iso(y - 1, 10, 1), (y) => iso(y, 9, 30));
// Seasons named by one year commonly run into the next, so they close a year later.
const season: Resolve = (m) => overYears(m[0], (y) => iso(y, 1, 1), (y) => iso(y + 1, 12, 31));
const calendar: Resolve = (m) => overYears(m[0], (y) => iso(y, 1, 1), (y) => iso(y, 12, 31));

/** Ordered most specific first; a later pattern never claims text an earlier one took. */
const PATTERNS: { kind: DateKind; re: RegExp; group?: number; resolve: Resolve }[] = [
	{ kind: "day", re: new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+${YEAR}\\b`, "gi"), resolve: (m) => day(+m[3], monthNumber(m[1]), +m[2]) },
	{ kind: "day", re: new RegExp(`\\b(\\d{1,2})\\s+${MONTH},?\\s+${YEAR}\\b`, "gi"), resolve: (m) => day(+m[3], monthNumber(m[2]), +m[1]) },
	{ kind: "day", re: /(?<![\d/])(\d{1,2})\/(\d{1,2})\/((?:19|20)\d\d)(?![\d/])/g, resolve: (m) => day(+m[3], +m[1], +m[2]) },
	{ kind: "fiscal-year", re: new RegExp(`\\b(?:fiscal\\s+years?|FYs?)\\s*(?:\\([^)]{1,6}\\)\\s*)?${YEAR_LIST}\\b`, "gi"), resolve: fiscal },
	{ kind: "fiscal-year", re: new RegExp(`\\b${YEAR_LIST}\\s+fiscal\\s+years?\\b`, "gi"), resolve: fiscal },
	{ kind: "season", re: new RegExp(`\\b${YEAR_LIST}\\s+(?:[a-z]+\\s+)?${SEASON}\\b`, "gi"), resolve: season },
	{ kind: "season", re: new RegExp(`\\b${SEASON}\\s+${YEAR_LIST}\\b`, "gi"), resolve: season },
	{ kind: "calendar-year", re: new RegExp(`\\b(?:calendar\\s+years?|CYs?)\\s+${YEAR_LIST}\\b`, "gi"), resolve: calendar },
	{ kind: "month", re: new RegExp(`\\b${MONTH},?\\s+(?:of\\s+)?${YEAR}\\b`, "gi"), resolve: (m) => {
		const mo = monthNumber(m[1]);
		return { start: iso(+m[2], mo, 1), end: iso(+m[2], mo, daysIn(+m[2], mo)) };
	} },
	{ kind: "year", re: new RegExp(`\\b(?:performance|payment|taxable|tax|reporting)\\s+years?\\s+(${YEAR_LIST})\\b`, "gi"), group: 1, resolve: (m) => calendar([m[1]] as unknown as RegExpExecArray) },
	// These years need not start in January, so the last one may run into the next.
	{ kind: "year", re: new RegExp(`\\b(?:plan|policy|program|school|award|crop|contract|coverage|benefit)\\s+years?\\s+(${YEAR_LIST})\\b`, "gi"), group: 1, resolve: (m) => overYears(m[1], (y) => iso(y, 1, 1), (y) => iso(y + 1, 12, 31)) },
	{ kind: "year", re: new RegExp(`\\b(?:for|during|in) the years?\\s+(${YEAR_LIST})\\b`, "gi"), group: 1, resolve: (m) => calendar([m[1]] as unknown as RegExpExecArray) },
	{ kind: "year", re: new RegExp(`\\bfor the (${YEAR_LIST}) (?:accident|plan|tax|taxable|policy|benefit) years?\\b`, "gi"), group: 1, resolve: (m) => calendar([m[1]] as unknown as RegExpExecArray) },
	{ kind: "year", re: new RegExp(`\\bonly (?:in|for|during) (?:the )?(${YEAR_LIST}) model years?\\b`, "gi"), group: 1, resolve: (m) => calendar([m[1]] as unknown as RegExpExecArray) },
	{ kind: "year", re: new RegExp(`\\b(?:in|for|during)\\s+((?:19|20)\\d\\d(?:,\\s+(?:19|20)\\d\\d)*,?\\s+(?:and|or)\\s+(?:19|20)\\d\\d)\\b`, "gi"), group: 1, resolve: (m) => calendar([m[1]] as unknown as RegExpExecArray) },
	{
		kind: "year",
		re: /\b(?:in|by|through|until|before|after|during|since|prior\s+to|(?:end|beginning|start|summer|fall|spring|winter)\s+of|early|late|mid-?)\s+((?:19|20)\d\d)\b(?!\s*(?:°|%|\/|-\d|\.\d|feet|foot|ft|GMT|UTC|hours?|hrs|Z\b|pounds|lbs?|kg|psi|hours|miles|units|tons|gallons|meters|percent|or more|or less|degrees|[Uu]\.?[Ss]\.?[Cc]))/gi,
		group: 1,
		resolve: (m) => calendar([m[1]] as unknown as RegExpExecArray),
	},
];

/** Finds every date or named period in `text`, in reading order, without overlaps. */
export function findDates(text: string): DateMention[] {
	const found: DateMention[] = [];
	if (!/(?:19|20)\d\d/.test(text)) return found;
	for (const { kind, re, group, resolve } of PATTERNS) {
		re.lastIndex = 0;
		let m: RegExpExecArray | null;
		while ((m = re.exec(text)) !== null) {
			const span = group === undefined ? m[0] : m[group];
			const startOffset = m.index + (group === undefined ? 0 : m[0].lastIndexOf(span));
			const endOffset = startOffset + span.length;
			if (found.some((f) => startOffset < f.endOffset && endOffset > f.startOffset)) continue;
			const range = resolve(m);
			if (range) found.push({ text: span, kind, ...range, startOffset, endOffset });
		}
	}
	return found.sort((a, b) => a.startOffset - b.startOffset);
}
