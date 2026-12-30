// ABOUTME: Finds calendar dates at day, month, quarter, season, part-year or year precision in article text.
// ABOUTME: Pure and deterministic; every date carries the last month it covers, so lateness is never overstated.

export type Precision = "day" | "month" | "quarter" | "season" | "part" | "year";

export interface FoundDate {
  /** Last month the stated period covers, YYYY-MM ("2019" gives 2019-12). */
  month: string;
  year: number;
  precision: Precision;
  text: string;
  start: number;
  end: number;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH = "(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\\.?";
const YEAR = "((?:19|20)\\d\\d)";
const GAP = "(?:,\\s*|\\s+)";
/** "After 2015" bounds a date from below, so it says neither when something will happen nor when it did. */
const ONLY_AFTER = /(?:\bafter|\bpost-?|\bnot before|\bno earlier than)\s*$/i;
const ORDINAL: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, "1st": 1, "2nd": 2, "3rd": 3, "4th": 4 };
const SEASON: Record<string, number> = { spring: 5, summer: 8, autumn: 11, fall: 11, winter: 12 };
const PART: Record<string, number> = { early: 4, beginning: 4, start: 4, mid: 8, middle: 8, late: 12, end: 12 };

export function monthNumber(name: string): number {
  return MONTHS.findIndex(m => m.startsWith(name.toLowerCase().slice(0, 3))) + 1;
}

const iso = (year: number, month: number) => `${year}-${String(month).padStart(2, "0")}`;

type Rule = { re: RegExp; precision: Precision; read: (m: RegExpExecArray) => [number, number] };

// Most specific first; a later rule never re-reads characters an earlier rule claimed.
const RULES: Rule[] = [
  { re: new RegExp(`\\b\\d{1,2}(?: ?(?:st|nd|rd|th))? ${MONTH}${GAP}${YEAR}\\b`, "gi"), precision: "day", read: m => [Number(m[2]), monthNumber(m[1])] },
  { re: new RegExp(`\\b${MONTH} \\d{1,2}(?: ?(?:st|nd|rd|th))?${GAP}${YEAR}\\b`, "gi"), precision: "day", read: m => [Number(m[2]), monthNumber(m[1])] },
  { re: new RegExp(`\\b${YEAR}-(0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])\\b`, "g"), precision: "day", read: m => [Number(m[1]), Number(m[2])] },
  { re: new RegExp(`\\b${MONTH},?(?: of)? ${YEAR}\\b`, "gi"), precision: "month", read: m => [Number(m[2]), monthNumber(m[1])] },
  { re: new RegExp(`\\bQ([1-4])(?: of)?,? ${YEAR}\\b`, "gi"), precision: "quarter", read: m => [Number(m[2]), Number(m[1]) * 3] },
  { re: new RegExp(`\\b(first|second|third|fourth|1st|2nd|3rd|4th) quarter(?: of)?,? ${YEAR}\\b`, "gi"), precision: "quarter", read: m => [Number(m[2]), ORDINAL[m[1].toLowerCase()] * 3] },
  { re: new RegExp(`\\b(first|second) half(?: of)?,? ${YEAR}\\b`, "gi"), precision: "part", read: m => [Number(m[2]), ORDINAL[m[1].toLowerCase()] * 6] },
  { re: new RegExp(`\\b(spring|summer|autumn|fall|winter)(?: of)?,? ${YEAR}\\b`, "gi"), precision: "season", read: m => [Number(m[2]), SEASON[m[1].toLowerCase()]] },
  { re: new RegExp(`\\b(early|beginning|start|mid|middle|late|end)(?: of|-| in)? ?${YEAR}\\b`, "gi"), precision: "part", read: m => [Number(m[2]), PART[m[1].toLowerCase()]] },
  { re: new RegExp(`\\b${YEAR}\\b`, "g"), precision: "year", read: m => [Number(m[1]), 12] },
];

/** Every date in `text` in reading order, without overlaps. */
export function findDates(text: string): FoundDate[] {
  const out: FoundDate[] = [];
  for (const rule of RULES) {
    for (const m of text.matchAll(rule.re)) {
      const start = m.index, end = start + m[0].length;
      if (out.some(d => start < d.end && end > d.start)) continue;
      const [year, month] = rule.read(m as RegExpExecArray);
      out.push({ month: iso(year, month), year, precision: rule.precision, text: m[0], start, end });
    }
  }
  return out.filter(d => !ONLY_AFTER.test(text.slice(0, d.start))).sort((a, b) => a.start - b.start);
}

/** Whole months from a to b, both YYYY-MM. */
export function monthsBetween(a: string, b: string): number {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
}
