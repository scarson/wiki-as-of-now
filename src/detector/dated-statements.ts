// ABOUTME: Finds "as of <date>" statements old enough that the value or status they report has gone out of date.
// ABOUTME: Deterministic; separates dated snapshots from effective dates, history and statements already superseded.
import { findDates, type CalendarDate } from "./dates";
import { blankQuotations } from "./plans";

export interface DatedStatement {
  /** True when the statement gives a current figure or numbered rank: things that move on by themselves. */
  changing: boolean;
  cue: string;
  date: CalendarDate;
  rule: string;
}

/** A snapshot is only treated as out of date once it is at least this many years old. */
export const MIN_AGE_YEARS = 3;
/** Figures and post-holders this old have, in practice, moved on. */
export const SETTLED_AGE_YEARS = 5;
/** Older snapshots are overwhelmingly deliberate history rather than neglected present-day facts. */
export const EARLIEST_YEAR = 2000;

const FRAME = /\b(as (?:of|at|on)|as per)\b((?:\s+(?:the|end|start|beginning|close|middle|time|census|estimates?|official|national|decennial|most|recent|fiscal|financial|academic|school|season|year|its|last|latest|update|of|in|for|at|to|early|mid|late|spring|summer|autumn|fall|winter|final|first|second|third|fourth|quarter|half|\d{1,2}(?:st|nd|rd|th)?|January|February|March|April|May|June|July|August|September|October|November|December|Jan\.?|Feb\.?|Mar\.?|Apr\.?|Jun\.?|Jul\.?|Aug\.?|Sept?\.?|Oct\.?|Nov\.?|Dec\.?),?){0,6})\s*(?:mid-)?\(?$/i;
const EFFECTIVE_EVENT =
  /\b(?:ceased|became|merged|dissolved|renamed|rebranded|abolished|replaced|transferred|closed|discontinued|expired|terminated|resigned|retired|(?:was|were|been) (?:sold|acquired|moved|split|removed|cancelled|canceled|suspended|disbanded|deactivated|decommissioned|upgraded|promoted|appointed))\b/i;
/** Sections that tell a story: a dated figure there belongs to its moment. */
const NARRATIVE_HEADING = /\b(?:history|career|life|development|background|legacy|reception|aftermath|incidents?|accidents|controvers\w+|death|war|campaign|releases?|production|origins?|construction)\b|\b(?:19|20)\d\d\b/i;
const HISTORICAL_HEADING = /\b(?:former|defunct|past|historical|(?:19|20)\d\d(?:\s*[–-]\s*(?:(?:19|20)?\d\d|present))?(?:s| census| season)?$|world war|timeline|chronology)\b|\b(?:19|20)\d\d\s*[–-]\s*(?:19|20)\d\d/i;

/** Figures that rarely move or are seldom counted again: areas, subdivisions, known species, a work's sales. */
const LASTING =
  /\b(?:km2|km²|hectares?|ha|acres?|square (?:miles?|kilomet(?:er|re)s?)|sqmi)\b|\ball\b[^.;]{0,50}\b(?:have|had|has) (?:now )?been\b|\b(?:species|subspecies|genera|genomes?|papers)\b|\b(?:sold|copies|gross(?:ed)?|downloads?|downloaded|streams|streamed|views)\b|\b(?:consist(?:s|ed|ing)? of|compris(?:es?|ed|ing)|divided (?:in)?to|subdivided|cosponsors)\b|\b(?:has|had|have|contains?|contained|includes?|included|are|were)\s+(?:\w+\s+){0,2}\d+\s+(?:\w+\s+){0,2}(?:villages|hamlets|districts|sub-?districts|municipalities|wards|barangays|parishes|townships|communes|counties|phums)\b/i;
/** Superlatives and lengths hold for longer than the figure quoted beside them. */
const SLOW_TO_CHANGE = /\b(?:largest|biggest|most|highest|longest|oldest|tallest|only|first|last|height|tall|length|long|depth|elevation|metres|meters|feet|miles|km|villages|municipalit(?:y|ies)|districts|provinces|states|wards|barangays|counties)\b/i;
/** Species, substances and single creative works are seldom counted again. */
const SELDOM_RECOUNTED = /\b(?:album|song|single|film|novel|book|video game|series|EP|species|genus|gene|protein|enzyme|chemical|virus|drug|disease)\b/i;
const PEOPLE_COUNT = /\b(?:population|inhabitants|residents|people|households|density)\b/i;
/** "2017 Union budget", "1990–91 Wildcats season": every figure belongs to that year. */
const YEAR_TITLE = /\b(?:1[89]|20)\d\d\b/;

/** Census rounds run about every ten years, so a figure from the current round is still the newest there is. */
const CURRENT_CENSUS_ROUND = 2020;
const INDIA =
  /\b(?:Indian?|Andhra Pradesh|Arunachal Pradesh|Assam|Bihar|Chhattisgarh|Goa|Gujarat|Haryana|Himachal Pradesh|Jharkhand|Karnataka|Kerala|Madhya Pradesh|Maharashtra|Manipur|Meghalaya|Mizoram|Nagaland|Odisha|Orissa|Punjab|Rajasthan|Sikkim|Tamil Nadu|Telangana|Tripura|Uttar Pradesh|Uttarakhand|West Bengal|Kashmir)\b/;
/** Places with no census since the year given. */
const LAST_CENSUS: [place: RegExp, year: number][] = [[INDIA, 2011], [/\bUkrain(?:e|ian)\b/, 2001], [/\bBosnia\b/, 2013],
  [/\bVenezuela/, 2011], [/\bCuba/, 2012], [/\bHaiti/, 2003], [/\bNigeria/, 2006], [/\bEthiopia/, 2007], [/\bSudan/, 2008], [/\bLibya/, 2006], [/\bYemen/, 2004], [/\bSyria/, 2004], [/\bIran/, 2016], [/\bMyanmar|\bBurmese\b/, 2014], [/\bAlgeria/, 2008], [/\bBurundi/, 2008]];
const CENSUS_TOPIC = /\b(?:census|population|populous|inhabitants|residents|households|houses|families|literacy|literate|sex ratio|scheduled (?:castes?|tribes?)|castes?|males|females|(?:primary|secondary|elementary) schools?|speakers|density|people)\b/i;
function isNewestCensus(text: string, subject: string, year: number): boolean {
  if (/\bcensus\b/i.test(text) && year >= CURRENT_CENSUS_ROUND) return true;
  if (/\b(?:population|inhabitants|residents|households)\b/i.test(text) && (year === CURRENT_CENSUS_ROUND || year === CURRENT_CENSUS_ROUND + 1)) return true;
  return CENSUS_TOPIC.test(text) && LAST_CENSUS.some(([place, last]) => year === last && place.test(`${subject} ${text}`));
}

const WITHOUT_YEARS = /\b(?:19|20)\d\d(?:\s*[–/-]\s*\d{2,4})?\b/g;
const NUMBER = String.raw`(?:\d[\d,.]*|dozens?|hundreds?|thousands?|millions?|billions?|half|a quarter|a third)`;
/** A count or amount of something: "340 employees", "$1.2 billion", "12.6% of", "a population of 5,000". */
const QUANTITY = new RegExp(
  String.raw`[$£€¥₹]\s?\d|\d\s?(?:%|percent|per cent)|\b(?:population|circulation|enrol?lment|membership|workforce|budget|revenue|income|turnover|capacity|endowment|net worth|literacy rate|unemployment|density|output|production|staff|fleet|audience|total|average|area)\b[^.;]{0,40}\d|\b(?:about|around|over|under|nearly|almost|approximately|roughly|some|only|at least|more than|fewer than|less than|up to|exceeds?)\s+${NUMBER}\b|\b${NUMBER}\s+(?:\p{L}[\p{L}'’-]*\s+){0,4}?\p{Ll}[\p{L}'’-]*(?:s|men|women|people|children|staff|aircraft|personnel|km|mi|ha|acres|times)\b`,
  "iu"
);
const NUMBERED_RANK = /\brank(?:s|ed|ing)?\b[^.;]{0,40}\d|\b(?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th))[- ](?:largest|most|highest|biggest|poorest|richest|busiest|oldest|tallest|longest)\b/i;
const UNFINISHED = /\b(?:under (?:construction|development|renovation|review|way)|underway|in (?:progress|development|production|talks)|not yet|yet to|still|ongoing|pending|planned|planning|proposed|awaiting|incomplete|unfinished|unreleased|remains? (?:un\w+|in|closed|open|vacant)|being \w+ed|(?:is|are|was|were) \w+ing)\b/i;
/** Work still going on outweighs any figure in the same sentence. */
const IN_HAND = /\b(?:under construction|being \w+ed|(?:is|are) (?:planned|proposed)|still stands?)\b/i;
const DURATION = /\b\d+\s+(?:years?|months?|weeks?|days?|hours?|minutes?)\b/gi;
const POST_HOLDER = /\b(?:mayor|president|chair(?:man|woman|person)?|CEO|chief \w+|director|head coach|coach|manager|captain|principal|chancellor|governor|minister|leader|owner|owned by|headed by|led by|editor|presenters?|hosts?|champions?|sponsor|anchors?|commander|superintendent|plays? (?:in|for)|compet(?:es?|ing) in)\b/i;
/** "$18 as of 2016" restates an old price in later money. */
const INFLATION = /\binflation\b|\bequivalent to\b|[$£€]\s?[,)]/i;
const EFFECTIVE_PHRASE = /\b(?:will|shall|effective|in effect|available|took effect|started|began|new)\b/i;
/** An opening sentence written in the past, or a short description saying so: the last figure is the final figure. */
const ENDED = /\b(?:defunct|former|disbanded|dissolved|demolished|discontinued|closed|extinct|cancelled|abolished|\d{4}\s*[–-]\s*\d{4})\b/i;

export function hasEnded(subject: string): boolean {
  if (ENDED.test(subject.slice(0, 90))) return true;
  const verb = /\b(is|are|was|were)\b/i.exec(subject);
  return verb !== null && /^w/i.test(verb[1]);
}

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

const PRESENT = /\b(?:is|are|has|have|stands)\b/i;
const PAST = /\b(?:was|were|had|did|won|became)\b|\b(?:has|have)\s+(?:\w+ly\s+)?(?:been|won|\w{2,}(?:ed|en))\b/i;
const HEADCOUNT = /\b(?:population|inhabitants|residents|households|students|pupils|employees|members|enrol?lment|speakers)\b/i;

/** A present-tense headcount dated in brackets, by "in <year>" or by its census: "its population is 6,540 (2012)". */
function presentFigure(text: string): { date: CalendarDate; cue: string } | null {
  const verb = PRESENT.exec(text);
  if (!verb || PAST.test(text) || !HEADCOUNT.test(text)) return null;
  for (const date of findDates(text)) {
    if (date.precision === "range" || date.precision === "decade") continue;
    const before = text.slice(0, date.start), after = text.slice(date.stop);
    const bracketed = /\d[\d,.]*(?:\s+[\w%]+){0,4}\s*\((?:in |est\.? |estimate |census |c\. )?$/i.test(before) && /^\s*(?:census|est\w*\.?|figures?|data)?\s*[);,]/i.test(after);
    const stated = verb.index < date.start && /\d[\d,.]*[^.;,()]{0,40}\s(?:in|at)\s(?:the\s)?$/i.test(before);
    const counted = /\b(?:to|at|in|per)\s+the\s+(?:\w+\s+)?$/i.test(before) && /^\s*(?:\w+\s+){0,2}census\b/i.test(after) && verb.index > date.stop;
    if (bracketed || stated || counted) return { date, cue: verb[0].toLowerCase() };
  }
  return null;
}

/** A neighbour with a later date, a figure and at least two of the same words reports the same thing again. */
function givesNewerValue(text: string, neighbour: string, date: CalendarDate): boolean {
  if (!/\d/.test(neighbour.replace(WITHOUT_YEARS, "")) || !findDates(neighbour).some((d) => d.year > date.year + 1)) return false;
  const words = (s: string) => new Set(s.toLowerCase().match(/\p{L}{4,}/gu) ?? []);
  const own = words(text);
  return [...words(neighbour)].filter((w) => own.has(w) && !/^(?:with|from|that|were|which|there|have|this|their|been|about)$/.test(w)).length >= 2;
}

/** True when the sentence carries an "as of" date too recent to have gone out of date. */
export const isRecentSnapshot = (sentence: string, today: string) =>
  snapshotDates(sentence).some((s) => s.date.end >= isoYearsAgo(today, MIN_AGE_YEARS));

export function findDatedStatement(sentence: string, heading: string, today: string, neighbours: string[] = [], subject = "", title = ""): DatedStatement | null {
  const snapshots = snapshotDates(sentence);
  const newest = snapshots.length > 0 ? snapshots.reduce((a, b) => (b.date.end > a.date.end ? b : a)) : presentFigure(blankQuotations(sentence));
  if (!newest) return null;
  const { date, cue } = newest;
  if (date.year < EARLIEST_YEAR || date.end >= isoYearsAgo(today, MIN_AGE_YEARS)) return null;
  const text = blankQuotations(sentence);
  if (isNewestCensus(text, subject, date.year)) return null;
  if (findDates(text).some((d) => d.end > date.end && d.year > date.year)) return null;
  if (text.split(/\s+/).length < 7 && /:$/.test(text)) return null;
  if ((date.precision === "day" || date.precision === "month") && (EFFECTIVE_EVENT.test(text) || EFFECTIVE_PHRASE.test(text))) return null;
  if (INFLATION.test(text)) return null;
  const lastHeading = heading.split(" / ").pop() ?? "";
  if (HISTORICAL_HEADING.test(lastHeading)) return null;
  if (neighbours.some((n) => isRecentSnapshot(n, today) || givesNewerValue(text, n, date))) return null;
  const undated = findDates(text).reduce((t, d) => t.slice(0, d.start) + " ".repeat(d.stop - d.start) + t.slice(d.stop), text);
  const body = undated.replace(WITHOUT_YEARS, " ").replace(DURATION, " ");
  const sort = IN_HAND.test(body) ? "unfinished" : QUANTITY.test(body) ? "figure" : UNFINISHED.test(body) ? "unfinished" : POST_HOLDER.test(body) ? "holder" : NUMBERED_RANK.test(body) ? "rank" : "status";
  const ended = hasEnded(subject) || YEAR_TITLE.test(title);
  const lasting = sort === "figure" && !PEOPLE_COUNT.test(body) && (LASTING.test(body) || SLOW_TO_CHANGE.test(body) || SELDOM_RECOUNTED.test(subject.slice(0, 120)) || !/\d/.test(body));
  const settled = date.end < isoYearsAgo(today, SETTLED_AGE_YEARS);
  const narrated = NARRATIVE_HEADING.test(heading);
  return { cue, date, changing: (sort === "figure" || sort === "rank") && !ended && settled && !narrated && !lasting, rule: narrated ? `${sort}-narrated` : ended ? `${sort}-ended` : !settled ? `${sort}-recent` : lasting ? `${sort}-lasting` : sort };
}
