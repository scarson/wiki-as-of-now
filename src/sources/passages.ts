// ABOUTME: Picks the few passages of a page that share an expired claim's words and carry later dates.
// ABOUTME: Deterministic; each passage is an unaltered piece of one line of the page, ready for word-for-word checks.
import { splitSentences } from "../scan/sentences";
import { prepareClaim, sentenceStems } from "./evidence";

export interface ClaimToSettle {
  title: string;
  sentence: string;
  due: string;
  /** A plan is settled by news from its due year on; an old figure only by a later year. */
  plan: boolean;
}

const MAX_PASSAGE_CHARS = 500;
const MIN_PASSAGE_CHARS = 20;
const MAX_LINES = 20_000;
const OUTCOME = /\b(?:open(?:ed|s)|complet(?:ed|ion)|launch(?:ed|es)|releas(?:ed|es)|premiered|held|won|began|started|cancel+ed|postponed|delayed|closed|population|total|census)\b/i;

/** Neighbouring sentences joined while they stay short; only pieces found unaltered in the line are kept. */
function pieces(line: string): string[] {
  if (line.length <= MAX_PASSAGE_CHARS) return [line];
  const out: string[] = [];
  let from = 0, to = 0;
  for (const s of splitSentences(line)) {
    const at = line.indexOf(s, to);
    if (at < 0) continue;
    if (to > from && at + s.length - from > MAX_PASSAGE_CHARS) { out.push(line.slice(from, to)); from = at; }
    if (to === from) from = at;
    to = Math.min(at + s.length, from + MAX_PASSAGE_CHARS);
  }
  if (to > from) out.push(line.slice(from, to));
  return out.map((p) => p.trim());
}

export function findPassages(claim: ClaimToSettle, pageText: string, limit = 4): string[] {
  const { dueYear, terms } = prepareClaim(claim);
  const title = sentenceStems(claim.title);
  const newest = claim.plan ? dueYear : dueYear + 1;
  const scored: { text: string; score: number; at: number }[] = [];
  const seen = new Set<string>();
  let at = 0;
  for (const line of pageText.split("\n", MAX_LINES)) {
    for (const text of pieces(line.trim())) {
      at++;
      if (text.length < MIN_PASSAGE_CHARS || seen.has(text)) continue;
      seen.add(text);
      const words = sentenceStems(text);
      let shared = 0, named = 0;
      for (const t of terms) if (words.has(t)) shared++;
      for (const t of title) if (words.has(t)) named++;
      if (shared + named === 0) continue;
      const years = (text.match(/\b(?:19|20)\d\d\b/g) ?? []).map(Number);
      const later = years.some((y) => y >= newest && y <= dueYear + 60);
      const score = Math.min(shared, 5) + Math.min(named, 2) * 0.75 + (later ? 2.5 : 0) + (OUTCOME.test(text) ? 0.75 : 0) + (/\d/.test(text) ? 0.25 : 0);
      if (score >= 2) scored.push({ text, score, at });
    }
  }
  return scored.sort((a, b) => b.score - a.score || a.at - b.at).slice(0, limit).map((s) => s.text);
}
