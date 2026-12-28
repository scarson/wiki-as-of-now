// ABOUTME: Finds "as of <date>" statements old enough that the value or status they report has gone out of date.
// ABOUTME: Deterministic; separates dated snapshots from effective dates, history and statements already superseded.
import { findDates, type CalendarDate } from "./dates";
import { blankQuotations } from "./plans";

export interface DatedStatement {
  cue: string;
  date: CalendarDate;
  rule: string;
}

/** A snapshot is only treated as out of date once it is at least this many years old. */
export const MIN_AGE_YEARS = 3;
/** Older snapshots are overwhelmingly deliberate history rather than neglected present-day facts. */
export const EARLIEST_YEAR = 2000;

const FRAME = /\b(as (?:of|at|on)|as per)\b((?:\s+(?:the|end|start|beginning|close|middle|time|census|estimates?|official|national|decennial|most|recent|fiscal|financial|academic|school|season|year|its|last|latest|update|of|in|for|at|to|early|mid|late|spring|summer|autumn|fall|winter|final|first|second|third|fourth|quarter|half|\d{1,2}(?:st|nd|rd|th)?|January|February|March|April|May|June|July|August|September|October|November|December|Jan\.?|Feb\.?|Mar\.?|Apr\.?|Jun\.?|Jul\.?|Aug\.?|Sept?\.?|Oct\.?|Nov\.?|Dec\.?),?){0,6})\s*(?:mid-)?\(?$/i;
const EFFECTIVE_EVENT =
  /\b(?:ceased|became|merged|dissolved|renamed|rebranded|abolished|replaced|transferred|closed|discontinued|expired|terminated|resigned|retired|(?:was|were|been) (?:sold|acquired|moved|split|removed|cancelled|canceled|suspended|disbanded|deactivated|decommissioned|upgraded|promoted|appointed))\b/i;
const HISTORICAL_HEADING = /\b(?:former|defunct|past|historical|(?:19|20)\d\d(?:\s*[–-]\s*(?:(?:19|20)?\d\d|present))?(?:s| census| season)?$|world war|timeline|chronology)\b|\b(?:19|20)\d\d\s*[–-]\s*(?:19|20)\d\d/i;

/** Census rounds run about every ten years, so a figure from the current round is still the newest there is. */
const CURRENT_CENSUS_ROUND = 2020;
const isNewestCensus = (text: string, subject: string, year: number) =>
  /\bcensus\b/i.test(text) && (year >= CURRENT_CENSUS_ROUND || (year === 2011 && /\bIndian?\b/.test(`${subject} ${text}`)));

const isoYearsAgo = (today: string, years: number) => `${Number(today.slice(0, 4)) - years}${today.slice(4)}`;

/** Every "as of <date>" snapshot in a sentence, oldest rules first applied by the caller. */
export function snapshotDates(sentence: string): { date: CalendarDate; cue: string }[] {
  const text = blankQuotations(sentence);
  const out: { date: CalendarDate; cue: string }[] = [];
  for (const date of findDates(text)) {
    const m = FRAME.exec(text.slice(Math.max(0, date.start - 80), date.start));
    if (m) out.push({ date, cue: m[1].toLowerCase() });
  }
  return out;
}

export function findDatedStatement(sentence: string, heading: string, today: string, neighbours: string[] = [], subject = ""): DatedStatement | null {
  const snapshots = snapshotDates(sentence);
  if (snapshots.length === 0) return null;
  const newest = snapshots.reduce((a, b) => (b.date.end > a.date.end ? b : a));
  const { date, cue } = newest;
  if (date.year < EARLIEST_YEAR || date.end >= isoYearsAgo(today, MIN_AGE_YEARS)) return null;
  const text = blankQuotations(sentence);
  if (isNewestCensus(text, subject, date.year)) return null;
  if (findDates(text).some((d) => d.end > date.end && d.year > date.year)) return null;
  if (text.split(/\s+/).length < 7 && /:$/.test(text)) return null;
  if (date.precision === "day" && EFFECTIVE_EVENT.test(text)) return null;
  const lastHeading = heading.split(" / ").pop() ?? "";
  if (HISTORICAL_HEADING.test(lastHeading)) return null;
  if (neighbours.some((n) => snapshotDates(n).some((s) => s.date.end > date.end))) return null;
  return { cue, date, rule: `${cue}-${date.precision}` };
}
