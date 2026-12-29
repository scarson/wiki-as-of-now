// ABOUTME: Splits a candidate sentence around its stale marker for the rust-underline render.
// ABOUTME: Prefers the marker preceding the selected year and round-trips (before+span+after === sentence).
import { markerPattern } from "../detector/markers";

export interface MarkerSplit {
  before: string;
  staleSpan: string;
  after: string;
}

export function splitSentenceAroundMarker(sentenceText: string, marker: string, year?: number): MarkerSplit {
  if (marker.length === 0) {
    return { before: sentenceText, staleSpan: "", after: "" };
  }
  const pattern = markerPattern(marker);
  let idx = sentenceText.search(pattern);
  if (idx === -1) {
    return { before: sentenceText, staleSpan: "", after: "" };
  }
  if (year !== undefined) {
    const target = sentenceText.slice(idx).search(new RegExp(`\\b${year}\\b`));
    if (target > 0) {
      const prefix = sentenceText.slice(0, idx + target);
      for (const match of prefix.matchAll(new RegExp(pattern.source, "gi"))) idx = match.index;
    }
  }
  return {
    before: sentenceText.slice(0, idx),
    staleSpan: sentenceText.slice(idx, idx + marker.length),
    after: sentenceText.slice(idx + marker.length),
  };
}
