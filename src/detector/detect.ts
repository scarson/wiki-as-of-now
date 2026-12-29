// ABOUTME: Stale-claim detection orchestrator — iterates parsed article sections and sentences.
// ABOUTME: Deterministic and LLM-free; asOfYear is always injected, never read from the clock.
import { findExpectationMarkers, extractYears, MARKER_STRENGTH } from "./markers";
import { governedYears } from "./governs";
import { scoreClaim } from "./score";
import { unresolvedClauses } from "./suppress";
import type { ParsedArticle, StaleCandidate } from "../domain/types";

/** Semantic version of the deterministic detector algorithm. */
export const DETECTOR_VERSION = "1.1.0";

/**
 * Code-point ceiling for each neighbor sentence included in surroundingText. The passage is
 * copied onto every ResearchMessage, so a pathological giant neighbor (e.g. a list-like
 * "sentence") must not balloon the message toward queue size limits; an oversized neighbor
 * is omitted, never truncated (the passage stays verbatim source text).
 */
const SURROUNDING_NEIGHBOR_MAX = 1000;

/**
 * Scans a parsed article for stale expectation claims and returns them sorted
 * by total score descending.
 *
 * For each sentence the detector:
 *   1. Finds expectation markers — sentences with none are skipped.
 *   2. Applies the year gate — only past years (year < asOfYear) are eligible.
 *      Sentences whose only year(s) are future are skipped entirely.
 *   3. Picks the highest-strength marker (first on ties) and the earliest past
 *      year (highest temporal risk).
 *   4. Scores the candidate; drops it when the scorer returns total === 0.
 *   5. Attaches a human-readable explanation including the section heading.
 *
 * Invariants: pure, no network, no model calls, no `new Date()`. Same inputs
 * always produce deeply-equal output.
 *
 * @param article  - A ParsedArticle produced by `parseArticle`.
 * @param asOfYear - The reference year to compare candidate years against.
 * @returns        StaleCandidate array sorted by score.total descending.
 */
export function detectStaleClaims(
  article: ParsedArticle,
  asOfYear: number
): StaleCandidate[] {
  const candidates: StaleCandidate[] = [];

  for (let sectionIndex = 0; sectionIndex < article.sections.length; sectionIndex++) {
    const section = article.sections[sectionIndex];

    for (let sentenceIndex = 0; sentenceIndex < section.sentences.length; sentenceIndex++) {
      const sentenceText = section.sentences[sentenceIndex].text;
      const { text, revised } = unresolvedClauses(sentenceText, asOfYear);

      // Step 1: require at least one expectation marker.
      const markers = revised ? [revised.marker] : findExpectationMarkers(text);
      if (markers.length === 0) continue;

      // Step 2: year gate — keep only past years.
      const pastYears = revised ? [revised.year] : extractYears(text).filter(y => y < asOfYear);
      if (pastYears.length === 0) continue;

      // Step 3: choose the strongest marker (first on ties) and the earliest GOVERNED past year.
      // NB: picking the EARLIEST past year means a sentence that opens with a
      // dateline AND carries a later forward target (e.g. "In 2015, ... expected
      // to deliver in 2020.") is anchored to the dateline year and suppressed by
      // suppress.ts Rule 1 — a deliberate precision-over-recall choice, not a bug
      // (see suppress.ts Rule 1 and docs/pitfalls DET-1 for the accepted recall gap).
      let chosenMarker = markers[0];
      for (let i = 1; i < markers.length; i++) {
        if ((MARKER_STRENGTH[markers[i]] ?? 0) > (MARKER_STRENGTH[chosenMarker] ?? 0)) {
          chosenMarker = markers[i];
        }
      }
      // governedYears drops incidental years (DET-3) but keeps a leading dateline
      // year for Rule 1 (governs.ts §2.2). No governed past year ⇒ the marker
      // targets nothing past ⇒ skip the sentence.
      const anchorable = governedYears(text, chosenMarker, pastYears);
      if (anchorable.length === 0) continue;
      const chosenYear = Math.min(...anchorable);

      // Step 4: score; drop if the scorer suppressed the candidate (total === 0).
      const scored = scoreClaim({ sentence: text, year: chosenYear, marker: chosenMarker, asOfYear });
      if (scored.total === 0) continue;

      // Step 5: build the candidate with a section-aware explanation clause.
      const sectionClause =
        section.heading !== ""
          ? ` Appears in section '${section.heading}'.`
          : " Appears in the lead.";

      // The claim passage: up to one adjacent sentence on each side, section-bounded.
      // Resolves pronoun/definite-article subjects ("The dam…") for the research layer;
      // null when the claim stands alone (the passage would equal the sentence itself).
      const neighbor = (i: number): string | undefined => {
        const t = section.sentences[i]?.text;
        return t !== undefined && [...t].length <= SURROUNDING_NEIGHBOR_MAX ? t : undefined;
      };
      const prev = neighbor(sentenceIndex - 1);
      const next = neighbor(sentenceIndex + 1);
      const surroundingText =
        prev === undefined && next === undefined
          ? null
          : [prev, sentenceText, next].filter((s): s is string => s !== undefined).join(" ");

      candidates.push({
        sentenceText,
        sectionHeading: section.heading,
        year: chosenYear,
        marker: chosenMarker,
        score: scored.breakdown,
        explanation: scored.explanation + sectionClause,
        sectionIndex,
        sentenceIndex,
        surroundingText,
      });
    }
  }

  // Sort by total descending; ties keep insertion order (stable sort in V8 ≥ Node 11).
  candidates.sort((a, b) => b.score.total - a.score.total);

  return candidates;
}
