// ABOUTME: Reads calendar dates in prose at day, month, season, quarter, half, year and decade precision.
// ABOUTME: Deterministic; every date carries the last ISO day it covers, so staleness is judged to the day.

export type DatePrecision = "day" | "month" | "season" | "year" | "range" | "decade";

export interface CalendarDate {
  /** Character span in the sentence. */
  start: number;
  stop: number;
  /** First year mentioned. */
  year: number;
  /** Last day the expression covers, as YYYY-MM-DD. */
  end: string;
  precision: DatePrecision;
}

const MONTHS = "Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?";
const MONTH_KEYS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const YEAR = "(?:19|20)\\d\\d";
const DAY = "(?:[12]\\d|3[01]|0?[1-9])(?:st|nd|rd|th)?";

const PATTERN = new RegExp(
  [
    `\\b(?<d1>${DAY})\\s+(?:of\\s+)?(?<m1>${MONTHS})\\.?,?\\s+(?<y1>${YEAR})\\b`,
    `\\b(?<m2>${MONTHS})\\.?\\s+(?:${DAY}\\s*(?:[-–—]|to|and)\\s*)?(?<d2>${DAY}),?\\s+(?<y2>${YEAR})\\b`,
    `\\b(?:${MONTHS})\\.?\\s*(?:[-–—/]|to|and|or)\\s*(?<m3>${MONTHS})\\.?,?\\s+(?<y3>${YEAR})\\b`,
    `\\b(?<m4>${MONTHS})\\.?,?\\s+(?:of\\s+)?(?<y4>${YEAR})\\b`,
    `\\b(?<iso>${YEAR}-(?:0[1-9]|1[0-2])-(?:[0-2]\\d|3[01]))\\b`,
    `\\b(?<season>spring|summer|autumn|fall|winter)\\s+(?:of\\s+)?(?<y5>${YEAR})\\b`,
    `\\b(?:Q(?<q1>[1-4])|(?<q2>first|second|third|fourth|last|final)\\s+quarter)(?:\\s+of)?,?\\s+(?<y6>${YEAR})\\b`,
    `\\b(?<h>first|second|latter)\\s+half\\s+of\\s+(?<y7>${YEAR})\\b`,
    `\\b(?<part>early|beginning of|start of|mid|middle of|late)[-–\\s]+(?:in\\s+)?(?<y8>${YEAR})\\b(?!s)`,
    `\\b(?<decade>${YEAR.replace("\\d\\d", "\\d0")})s\\b`,
    `\\b(?<r1>${YEAR})\\s*(?:[-–—/]|\\s(?:to|and|until|through)\\s)\\s*(?<r2>${YEAR}|\\d\\d)\\b(?!-)`,
    `\\b(?<y9>${YEAR})\\b`,
  ].join("|"),
  "gi"
);

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, month: number) => `${y}-${pad(month)}-${pad(new Date(Date.UTC(y, month, 0)).getUTCDate())}`;
const monthNumber = (name: string) => MONTH_KEYS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/** A bare number is a year only when nothing around it says it is a count, a price or a BC date. */
function isQuantity(text: string, start: number, stop: number): boolean {
  if (/[$£€¥₹#+−]\s?$|\b(?:No|no|number|Route|Highway|page|pp?|flight|model|version)\.?\s$|\d[,.]$|[A-Za-z]-$/.test(text.slice(Math.max(0, start - 9), start))) return true;
  return /^(?:[,.]\d|[%°])|^\s(?:BC|BCE|m|km|ft|feet|metres|meters|miles|seats?|people|kg|MW|hectares|acres|copies|units|students|employees|members|inhabitants|residents|spectators|rpm|hp|kW|mm|cc|euros?|dollars|pounds|points|votes|men|troops|soldiers|households|families|K|lb|tonnes|tons)\b/.test(text.slice(stop, stop + 14));
}

export function findDates(text: string): CalendarDate[] {
  const out: CalendarDate[] = [];
  for (const m of text.matchAll(PATTERN)) {
    const g = m.groups as Record<string, string | undefined>;
    const start = m.index;
    const stop = start + m[0].length;
    let year: number;
    let end: string;
    let precision: DatePrecision;
    if (g.y1 || g.y2) {
      year = Number(g.y1 ?? g.y2);
      const month = monthNumber((g.m1 ?? g.m2) as string);
      const day = Math.min(parseInt((g.d1 ?? g.d2) as string, 10), Number(lastDay(year, month).slice(8)));
      end = `${year}-${pad(month)}-${pad(day)}`;
      precision = "day";
    } else if (g.y3 || g.y4) {
      // "may 2019" in lower case is the verb, not the month.
      if (g.m4 === "may") continue;
      year = Number(g.y3 ?? g.y4);
      end = lastDay(year, monthNumber((g.m3 ?? g.m4) as string));
      precision = "month";
    } else if (g.iso) {
      year = Number(g.iso.slice(0, 4)); end = g.iso; precision = "day";
    } else if (g.season) {
      year = Number(g.y5);
      const s = g.season.toLowerCase();
      end = s === "spring" ? lastDay(year, 6) : s === "summer" ? lastDay(year, 9) : s === "winter" ? lastDay(year + 1, 3) : lastDay(year, 12);
      precision = "season";
    } else if (g.y6) {
      year = Number(g.y6);
      const q = g.q1 ? Number(g.q1) : { first: 1, second: 2, third: 3, fourth: 4, last: 4, final: 4 }[(g.q2 as string).toLowerCase()] ?? 4;
      end = lastDay(year, q * 3); precision = "season";
    } else if (g.y7) {
      year = Number(g.y7); end = lastDay(year, g.h?.toLowerCase() === "first" ? 6 : 12); precision = "season";
    } else if (g.y8) {
      year = Number(g.y8);
      const p = (g.part as string).toLowerCase();
      end = lastDay(year, /^(?:early|beg|start)/.test(p) ? 4 : /^mid/.test(p) ? 8 : 12); precision = "season";
    } else if (g.decade) {
      year = Number(g.decade); end = lastDay(year + 9, 12); precision = "decade";
    } else if (g.r1) {
      year = Number(g.r1);
      const second = g.r2 as string;
      const last = second.length === 2 ? Number(g.r1.slice(0, 2) + second) : Number(second);
      if (last < year) {
        if (isQuantity(text, start, start + 4)) continue;
        out.push({ start, stop: start + 4, year, end: lastDay(year, 12), precision: "year" });
        continue;
      }
      end = lastDay(last, 12); precision = "range";
    } else {
      if (isQuantity(text, start, stop)) continue;
      year = Number(g.y9); end = lastDay(year, 12); precision = "year";
    }
    out.push({ start, stop, year, end, precision });
  }
  return out;
}

/** True when the whole period the date covers lies before `today` (YYYY-MM-DD). */
export function hasPassed(date: Pick<CalendarDate, "end">, today: string): boolean {
  return date.end < today;
}
