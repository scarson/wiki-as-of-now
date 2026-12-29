// ABOUTME: Decides whether one sentence states something whose date has passed, and says why in fixed words.
// ABOUTME: Deterministic and LLM-free; the reference day is injected, never read from the clock.
import { findDatedStatement, snapshotDates } from "./dated-statements";
import { findDates, hasPassed } from "./dates";
import { findOverduePlan, findUndatedPlan } from "./plans";

/**
 * overdue_plan    — still written as the future, though its date has passed.
 * dated_statement — an "as of <date>" figure or numbered rank that has had years to change.
 * dated_status    — any other "as of <date>" statement: old, but it may still hold.
 * past_plan       — a past plan with no word on what happened, or future wording that is often told as history.
 */
export type ExpiredKind = "overdue_plan" | "dated_statement" | "dated_status" | "past_plan";

export interface SentenceContext {
  text: string;
  /** Heading path, sections separated by " / ". */
  heading: string;
  previous: string;
  next: string;
  /** Article title, when known. */
  title?: string;
  /** What the article is about (short description and opening sentence), when known. */
  subject?: string;
}

export interface ExpiredClaim {
  kind: ExpiredKind;
  cue: string;
  /** The date as written. */
  date: string;
  /** Last day the date covers (YYYY-MM-DD). */
  due: string;
  year: number;
  rule: string;
}

const FICTION_TITLE = /\b[Cc]haracters (?:of|in|from)\b|\bcharacters\b.*\bseries\b|\((?:fictional )?character\)$/;
const FICTION = /\b(?:plot|synopsis|storyline|story|fictional|characters?|in-universe|premise|episodes?)\b/i;
const NAME_LISTS = /\b(?:discography|bibliography|filmography|winners|recipients|publications|chart)\b/i;
/** "1980 in sports", "May 26": chronicles written in the narrative future. */
const CHRONICLE_TITLE = /^(?:\d{3,4}s?(?: BC)?(?: in\b.*)?|(?:January|February|March|April|May|June|July|August|September|October|November|December)(?: \d{1,2}| \d{4}(?: in\b.*)?)?|Timeline of .*)$/;
/** "June 20, 2006 – The minister announces …" */
const CHRONICLE_ENTRY = /^(?:(?:\d{1,2} )?(?:January|February|March|April|May|June|July|August|September|October|November|December)(?: \d{1,2})?,?(?: \d{4})?|\d{4})\s*[–—:-]\s/;
const OUTCOME =
  /\b(?:opened|completed|released|launched|cancel+ed|postponed|delayed|abandoned|scrapped|shelved|finished|premiered|did not|never|was held|were held|took place|instead|failed|began|started|entered service|rescheduled|suspended|fell through)\b/i;

/** The next sentence picks the plan up again and says what came of it. */
const SETTLED_NEXT =
  /^(?:It|This|They|These|The \w+(?: \w+)?|However,?(?: \w+){1,4}|But \w+|Later,? \w+|In .{3,25}, (?:it|the \w+)|On .{3,25}, (?:it|the \w+)) (?:was |were |had been |has been |has |have |finally |officially |later |eventually |ultimately |subsequently )*(?:opened|completed|released|launched|cancel+ed|postponed|delayed|abandoned|scrapped|shelved|finished|premiered|held|took place|failed|began|started|entered service|rescheduled|suspended|fell through|pushed back|blocked|inaugurated|did not|never)\b/;

/** Before this year, "will" is mostly a story told in the narrative future. */
const EARLIEST_OPEN_YEAR = 2010;
/** "2017 Pan Cup", "Field hockey at the 2017 SEA Games": the article is about one dated event. */
const EVENT_TITLE = /^(?:19|20)\d\d(?:\s*[–-]\s*\d{2,4})?\s+[^(]|\b(?:at|of|in) the (?:19|20)\d\d\b|\b(?:19|20)\d\d\b(?:\s*[–-]\s*\d{2,4})? .*\b(?:season|elections?|championships?|tournament|cup|league|games|open|qualif\w+|draft|tour|grand prix)\b/i;
/** Standing rules of a competition hold for every edition, so they are not plans. */
const STANDING_RULE = /\b(?:shall|if|unless|should|who|whoever|whichever|whenever|in case|in the event)\b/i;
const RULES_HEADING = /\b(?:rules?|regulations?|formats?|tie[- ]?break\w*|criteria|points?|qualif\w+|system|eligib\w+|prizes?|scoring|classification)\b/i;
const LONG_SENTENCE_WORDS = 30;
const longWords = (s: string) => new Set(s.toLowerCase().match(/[a-z]{5,}/g) ?? []);

/** Why an open plan may be history rather than neglect; null when nothing suggests it. */
function doubt(c: SentenceContext, year: number, rule: string): string | null {
  if (year < EARLIEST_OPEN_YEAR) return "old";
  if (rule.startsWith("will") && c.text.split(/\s+/).length >= LONG_SENTENCE_WORDS) return "long";
  const told = /\b(?:was|were|opened|began|won|\w{3,}ed)\b/.test(c.next) && !/\b(?:will|expected|scheduled)\b/.test(c.next);
  if (told) {
    const own = longWords(c.text);
    if ([...longWords(c.next)].filter((w) => own.has(w)).length >= 2) return "told";
  }
  return null;
}

/** "The winners will be promoted" in an article about the 2015–16 cup. */
function eventPlan(c: SentenceContext, today: string): ExpiredClaim | null {
  const title = c.title ?? "";
  if (!EVENT_TITLE.test(title) || c.text.split(/\s+/).length >= LONG_SENTENCE_WORDS) return null;
  if (STANDING_RULE.test(c.text) || RULES_HEADING.test(c.heading)) return null;
  const [date] = findDates(title);
  if (!date || date.year < EARLIEST_OPEN_YEAR || !hasPassed(date, today)) return null;
  const plan = findUndatedPlan(c.text, today);
  if (!plan || SETTLED_NEXT.test(c.next)) return null;
  return { kind: "overdue_plan", cue: plan.cue, date: "", due: date.end, year: date.year, rule: plan.rule };
}

export function classifySentence(c: SentenceContext, today: string): ExpiredClaim | null {
  if (FICTION.test(c.heading) || NAME_LISTS.test(c.heading) || FICTION_TITLE.test(c.title ?? "")) return null;

  const snapshot = findDatedStatement(c.text, c.heading, today, [c.previous, c.next], c.subject ?? "", c.title ?? "");
  if (snapshot) {
    const { date } = snapshot;
    return { kind: snapshot.changing ? "dated_statement" : "dated_status", cue: snapshot.cue, date: c.text.slice(date.start, date.stop), due: date.end, year: date.year, rule: snapshot.rule };
  }
  // A fresh "as of" date says the plan was checked recently.
  if (snapshotDates(c.text).some((s) => s.date.end >= `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`)) return null;

  if (CHRONICLE_TITLE.test(c.title ?? "") || CHRONICLE_ENTRY.test(c.text)) return null;
  const plan = findOverduePlan(c.text, today);
  if (!plan) return eventPlan(c, today);
  if (plan.tense === "open" && SETTLED_NEXT.test(c.next) && findDates(c.next).every((d) => hasPassed(d, today))) return null;
  if (plan.tense === "past" && OUTCOME.test(c.next) && findDates(c.next).some((d) => d.end >= plan.date.end || hasPassed(d, today))) return null;
  const { date } = plan;
  const doubtful = plan.tense === "open" ? doubt(c, date.year, plan.rule) : null;
  return {
    kind: plan.tense === "open" && !doubtful ? "overdue_plan" : "past_plan",
    cue: plan.cue,
    date: c.text.slice(date.start, date.stop),
    due: date.end,
    year: date.year,
    rule: doubtful ? `${plan.rule}-${doubtful}` : plan.rule,
  };
}
