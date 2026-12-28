// ABOUTME: Nominates cited pages that may say what became of an expired claim, by shared words and later dates.
// ABOUTME: Deterministic retrieval only: a nomination is a page to read, never a statement of what happened.
import { findDates } from "../detector/dates";
import type { CitedSource } from "../scan/prose";

const STOPWORDS = new Set(
  "about above after again against also although among another approximately around because been before being below between both could currently does during each either estimated expected first following from further given have having however including into itself last later least less like made make many more most much near nearly number only other others over part planned plans present same scheduled second several shall should since some still such than that their them then there these they this those through time total under until upon very were what when where which while will with within without would year years january february march april june july august september october november december according".split(" ")
);

const words = (s: string) => new Set((s.toLowerCase().match(/\p{L}[\p{L}\p{M}'’-]{3,}/gu) ?? []).map((w) => w.replace(/['’]s$/, "")).filter((w) => !STOPWORDS.has(w)));
/** Folds simple endings so "opening" meets "opened" and "stations" meets "station". */
const stem = (w: string) => w.replace(/(?:ings?|ed|es|s|e)$/, "");
const stems = (s: string) => new Set([...words(s)].map(stem).filter((w) => w.length > 2));

export interface PreparedClaim {
  dueYear: number;
  terms: Set<string>;
}

export function prepareClaim(c: { title: string; sentence: string; due: string }): PreparedClaim {
  const title = stems(c.title);
  return { dueYear: Number(c.due.slice(0, 4)), terms: new Set([...stems(c.sentence)].filter((t) => !title.has(t))) };
}

/** Claim terms shared with a sentence that carries a date from `fromYear` on (the due year, by default); 0 when none is. */
export function evidenceScore(claim: PreparedClaim, sentence: string, sentenceStems: Set<string> = stems(sentence), fromYear = claim.dueYear): number {
  let shared = 0;
  for (const t of claim.terms) if (sentenceStems.has(t)) shared++;
  if (shared === 0 || !findDates(sentence).some((d) => d.year >= fromYear)) return 0;
  return shared;
}

export const sentenceStems = stems;

export function sourceYear(s: CitedSource): number | null {
  const m = /\b(?:19|20)\d\d\b/.exec(s.date) ?? /\/((?:19|20)\d\d)[/-]/.exec(s.url);
  return m ? Number(m[1] ?? m[0]) : null;
}
