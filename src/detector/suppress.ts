// ABOUTME: Negative-pattern suppression — returns a penalty score that reduces false positives
// ABOUTME: in stale-claim detection by identifying historical narration, quotations, and resolved claims.
import { findExpectationMarkers, markerPattern } from "./markers";

/**
 * A single "date-ish" token that can legitimately sit between a leading frame
 * word and the year: a day number (1–2 digits), a month name (full or common
 * abbreviation), or a loose qualifier (early/late/mid), each optionally trailed
 * by a `.`/`,` and required whitespace; a qualifier may instead be hyphenated to
 * what it qualifies ("mid-2024", "mid-March"). Allowing a small, bounded run of these
 * lets the dateline frame absorb full dates ("On 30 August 2018", "On April 6,
 * 2009") and month datelines ("In March 2013", "In early 2007") — while NOT
 * matching filler words, so "In the 2008 budget, the Navy plans to..." is left
 * alone (the forward claim survives).
 */
export const DATELINE_DATE_TOKEN =
  "(?:(?:\\d{1,2}|January|February|March|April|May|June|July|August|September|October|November|December|" +
  "Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec|early|late|mid)\\.?,?\\s+|(?:early|late|mid)-)";

/**
 * A sentence-initial temporal frame: In/By/During/As of/On + up to three
 * date-ish tokens + a 4-digit year (1900–2099, kept identical to the range
 * `extractYears` recognizes so the frame year can match a claim's anchor year).
 * The year is captured in group 1. "On" is included because "On <date>, X did
 * Y" is overwhelmingly historical narration (the dominant real false-positive
 * class); genuine forward claims begin with their subject, not a leading date.
 *
 * ⚠ The year alternatives MUST stay grouped — an un-grouped `...|20\d\d`
 * would let the bare year branch match any 20xx year anywhere in the sentence
 * and over-suppress valid claims.
 */
export const DATELINE_REGEX = new RegExp(
  `^(?:In|By|During|As of|On)\\s+(?:${DATELINE_DATE_TOKEN}){0,3}(19\\d\\d|20\\d\\d)\\b`,
  "i"
);

/**
 * A resolution cue (later/subsequently/ultimately) IMMEDIATELY followed by a
 * past-participle resolution verb — the form that signals the article resolved
 * the claim nearby (e.g. "later completed", "subsequently cancelled"). Bare
 * "later"/"ultimately" are ordinary temporal adverbs ("deployed later in 2017")
 * and must NOT suppress, so the verb is required.
 */
const RESOLUTION_REGEX =
  /\b(?:later|subsequently|ultimately)\s+(?:was\s+|were\s+|been\s+)?(?:completed|cancell?ed|abandoned|withdrawn|terminated|scrapped|halted|shelved|delivered|finished|resolved|retired|decommissioned|dropped|suspended|postponed|delayed|moved|pushed|slipped|revised|rescheduled|deferred)\b/i;

/**
 * A contrast ("but", "however") that reports a delay or cancellation, within one
 * clause. Words that make the setback hypothetical, absent, or still ahead stop
 * the match ("but could be delayed", "but no delays were reported").
 * Negation must govern the setback itself: "did not occur due to delays" confirms the delay.
 */
const SETBACK_REGEX =
  /\b(?:but|however)\b(?:(?!\b(?:may|might|could|would|can|should|will|if|no)\b)[^.;]){0,100}?\b(?<!(?:\b(?:not|never)|n['’]t)\s+(?:(?:be|been)\s+)?)(?:delays|delayed|postponed|cancell?ed|scrapped|scrubbed|abandoned|shelved|pushed back|moved to (?:\w+ )?(?:19|20)\d\d)\b/i;

/**
 * A plan stated as an aside, whose main clause then reports a delay or
 * cancellation ("Originally planned to open in 2018, the project was repeatedly
 * delayed"). A finite plan ("is expected to open in 2022, …") is a claim of its
 * own and does not match.
 */
const ASIDE_PLAN_SETBACK_REGEX =
  /(?<!\b(?:is|are|was|were|be|been)\s(?:\w{1,20}\s)?)\b(?:scheduled|planned|expected)\s(?:to|for|in|by)\b[^.;,]{0,60},\s[^.;,]{0,80}?\b(?:(?:was|were|has been|have been|had been)\s(?:\w{1,20}ly\s)?(?:delayed|postponed|cancell?ed|scrapped|abandoned|shelved|pushed back)|slipped)\b/i;

/**
 * Past-tense verbs that report a statement ("announced", "said"). A date attached to
 * one is the date of the statement, whichever side of the verb it stands on.
 */
export const STATEMENT_VERB =
  "announced|reported|stated|said|revealed|disclosed|noted|explained|pledged|confirmed|published|" +
  "claimed|predicted|warned|suggested|indicated|wrote";

/**
 * Past-tense speech/announcement/acquisition-event verbs. When one of these is
 * followed (within the same clause) by an "on/in <date>" of the claim's year,
 * the sentence is narrating a past event and attributing the forward claim to
 * it ("X announced plans to ... in January 2010", "Reuters reported on 1 June
 * 2022 that ... plans to ..."). The list is deliberately limited to event /
 * reporting verbs — NOT forward-action verbs (deliver, field, build, launch,
 * test), which are usually the claim itself — so a directly-asserted forward
 * target ("will be delivered in 2019") is never mistaken for a dateline.
 */
const REPORTING_VERB =
  `${STATEMENT_VERB}|unveiled|released|awarded|ordered|signed|allocated|selected|approved|adopted|` +
  "estimated|forecast|projected";

/**
 * Asserts that the verb which follows is not in the forward passive ("to be
 * selected", "will be formally awarded"). There the verb is the predicted event
 * itself, so a date after it is the claim's target rather than an attribution.
 */
export const NOT_FORWARD_PASSIVE = "(?<!\\bbe\\s+(?:\\w+ly\\s+)?)";

/** A marker's target date, close enough after it to belong to it ("expected to open in late 2022"). */
const TARGET_DATE = new RegExp(`^[^.;]{0,60}?\\b(?:in|by|on|for)\\s+(?:${DATELINE_DATE_TOKEN}){0,3}((?:19|20)\\d\\d)\\b`, "i");

interface RevisedTarget {
  marker: string;
  year: number;
}

/**
 * The forward claim after a reported setback whose own date has passed ("… but was delayed and is now
 * expected to open in 2022"). The article then still asserts an outdated plan.
 */
function revisedTarget(afterSetback: string, asOfYear: number): RevisedTarget | null {
  for (const marker of findExpectationMarkers(afterSetback)) {
    const at = markerPattern(marker).exec(afterSetback);
    // The final word of a marker can introduce the date itself ("scheduled for May 2022").
    const prefix = marker.replace(/ (?:in|by|on|for)$/, "");
    const target = at && TARGET_DATE.exec(afterSetback.slice(at.index + prefix.length));
    if (target && Number(target[1]) < asOfYear) return { marker, year: Number(target[1]) };
  }
  return null;
}

/**
 * Penalty reported for each suppression rule that fires. Its size carries no
 * weight: score.ts drops a claim whenever the penalty is non-zero, which embodies
 * the precision-over-recall design choice.
 */
const SUPPRESSION_PENALTY = 100;

/**
 * Computes a non-negative suppression penalty for `sentence`.
 *
 * Returns `SUPPRESSION_PENALTY × (number of rules that fire)`, or `0` if
 * none fire. A non-zero return signals that the sentence matches a known
 * false-positive pattern; the scorer treats it as a veto.
 *
 * @param sentence - The sentence under evaluation.
 * @param year     - The claim's anchor year (the past year the scorer is
 *                  scoring). Used by the dateline rule: a leading temporal
 *                  frame is only narration when its year IS the claim's year.
 * @param asOfYear - The reference year; a revised target before it has passed. Defaults to
 *                  the first year in which the claim itself is past.
 */
export function suppressionScore(sentence: string, year: number, asOfYear: number = year + 1): number {
  let rulesHit = 0;

  // Rule 1 — historical dateline narration.
  // Fires when the sentence opens with a temporal frame (DATELINE_REGEX) AND
  // that frame year equals the claim's anchor `year`. A leading dateline whose
  // year IS the claim year means the marker reports a past intention/statement
  // made AT that time (e.g. "In March 2013, the administration announced plans
  // to add...") rather than an unresolved forward claim.
  //
  // The `year` argument is the year detect.ts chose for this candidate. detect.ts
  // picks the EARLIEST past year in the sentence, so for a sentence that opens
  // with a dateline AND carries a later forward target (e.g. "In 2015, ... was
  // expected to deliver in 2020."), the chosen year is the dateline (2015) and
  // the whole sentence is suppressed. That is the deliberate precision-over-recall
  // choice: such "In <year-A>, ... <marker> ... in <year-B>" sentences are
  // ambiguous between historical narration and a live forward claim, and we
  // favour suppression. The accepted recall gap is recorded in the plan's
  // Discoveries and docs/pitfalls (DET-1). Called directly with year == the
  // later target (B != A), Rule 1 does NOT fire — but detect.ts never passes B.
  const datelineMatch = DATELINE_REGEX.exec(sentence);
  if (datelineMatch && Number(datelineMatch[1]) === year) {
    rulesHit++;
  }

  // Rule 2 — quotation.
  // Fires when an expectation marker sits inside a quoted span.
  // Guards: a marker quoted from a source is not asserted by the article
  // (e.g. 'a spokesman said it "is expected to launch in 2017"').
  const quotedSpanPattern = /"([^"]*)"/g;
  let quotedMatch: RegExpExecArray | null;
  while ((quotedMatch = quotedSpanPattern.exec(sentence)) !== null) {
    const span = quotedMatch[1];
    if (findExpectationMarkers(span).length >= 1) {
      rulesHit++;
      break; // one fired quote is enough to count the rule once
    }
  }

  // Rule 3 — later-resolution cue.
  // Fires only when a resolution cue is followed by a resolution verb
  // (RESOLUTION_REGEX), i.e. the article resolved the claim nearby
  // (e.g. "The merger, later completed, was expected to close in 2018.").
  // A bare temporal "later"/"ultimately" ("deployed later in 2017") is a
  // forward statement and must NOT suppress.
  if (RESOLUTION_REGEX.test(sentence)) {
    rulesHit++;
  }

  // Rule 4 — mid-sentence attribution (the residual FP class the leading
  // dateline rule can't reach). Fires when a past reporting/event verb is
  // followed, within the same clause (no sentence break) and a bounded gap, by
  // an "on/in <date>" whose year is the claim's anchor `year`. That dates the
  // claim to a past announcement/report/award rather than asserting it now
  // (e.g. "X announced plans to acquire ... in January 2010", "Reuters reported
  // on 1 June 2022 that ... plans to ..."). Tying the date to the claim year and
  // requiring the verb to PRECEDE the date keeps it precise — a directly-asserted
  // forward target ("will be delivered in 2019") has no reporting verb before it,
  // and one whose own verb is on the list ("to be selected in 2018") is excluded by
  // NOT_FORWARD_PASSIVE.
  const attributionRegex = new RegExp(
    `${NOT_FORWARD_PASSIVE}\\b(?:${REPORTING_VERB})\\b[^.]{0,80}?\\b(?:on|in)\\s+(?:${DATELINE_DATE_TOKEN}){0,3}${year}\\b`,
    "i"
  );
  if (attributionRegex.test(sentence)) {
    rulesHit++;
  }

  return SUPPRESSION_PENALTY * (rulesHit + reportedSetbacks(sentence, asOfYear).rulesHit);
}

/**
 * A setback resolves only its own plan. Exclude resolved clauses before choosing the marker and year,
 * keeping a semicolon followed by a contrast ("; however, ...") with the clause it answers.
 */
export function unresolvedClauses(sentence: string, asOfYear: number): { text: string; revised: RevisedTarget | null } {
  const live: string[] = [];
  let revised: RevisedTarget | null = null;
  for (const clause of sentence.split(/;(?!\s*(?:but|however)\b)/i)) {
    const result = reportedSetbacks(clause, asOfYear);
    if (result.rulesHit > 0) continue;
    live.push(clause);
    revised ??= result.revised;
  }
  const text = live.join(";").trim();
  // A leading dateline still belongs to the historical narration rule.
  return { text, revised: DATELINE_REGEX.test(text) ? null : revised };
}

function reportedSetbacks(sentence: string, asOfYear: number): { rulesHit: number; revised: RevisedTarget | null } {
  let rulesHit = 0;
  let revised: RevisedTarget | null = null;
  function checkPlanAfter(setback: RegExpExecArray): void {
    const after = sentence.slice(setback.index + setback[0].length);
    revised = revisedTarget(after, asOfYear);
    if (!revised) rulesHit++;
  }
  // Rule 5 — reported setback.
  // Fires when a claim is followed in the same sentence by a contrast reporting
  // that it was delayed or cancelled (SETBACK_REGEX), i.e. the article already
  // records what became of it ("was planned to enter service in 2011 but was
  // delayed until October 2013"). The marker must come first: after "was delayed,
  // but is scheduled for 2025" the claim is the live one. Only the semicolon clause
  // the contrast answers is searched, so a setback to one item does not veto a
  // claim about another. A revised target that has itself passed keeps the claim live
  // (revisedTarget).
  const setback = SETBACK_REGEX.exec(sentence);
  if (setback) {
    const before = sentence.slice(0, setback.index).replace(/[;,\s]+$/, "");
    const contrastedClause = before.slice(before.lastIndexOf(";") + 1);
    if (findExpectationMarkers(contrastedClause).length > 0) checkPlanAfter(setback);
  }
  // The same outcome told with the plan as an aside to it (ASIDE_PLAN_SETBACK_REGEX).
  const asideSetback = ASIDE_PLAN_SETBACK_REGEX.exec(sentence);
  if (asideSetback) checkPlanAfter(asideSetback);

  return { rulesHit, revised };
}
