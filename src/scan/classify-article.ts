// ABOUTME: Applies the sentence rules across one article's candidate sentences, using article-level evidence.
// ABOUTME: Deterministic; turns extracted candidates into list entries that carry their page and location.
import { classifySentence, type ExpiredKind } from "../detector/expired";
import { isRecentSnapshot } from "../detector/dated-statements";
import type { CitedSource } from "./prose";

/** One article as written by the dump extractor (short keys keep the bulk file small). */
export interface CandidateArticle {
  id: number;
  t: string;
  rev: number;
  ts: string;
  sd: string;
  lp: 0 | 1;
  dp: 0 | 1;
  ub: 0 | 1;
  lead: string;
  c: { i: number; s: string; h: string; l: 0 | 1; p: string; n: string; r: CitedSource[]; u: 0 | 1 }[];
}

export interface ListedClaim {
  pageId: number;
  title: string;
  revisionId: number;
  index: number;
  sentence: string;
  heading: string;
  previous: string;
  next: string;
  kind: ExpiredKind;
  cue: string;
  date: string;
  due: string;
  year: number;
  rule: string;
  livingPerson: boolean;
  disputed: boolean;
  tagged: boolean;
  list: boolean;
  shortDescription: string;
  lead: string;
  refs: CitedSource[];
}

const contentWords = (s: string) => new Set(s.toLowerCase().match(/\p{L}{4,}/gu) ?? []);

/** Share of the smaller sentence's content words found in the other. */
function overlap(a: Set<string>, b: Set<string>): number {
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / Math.max(1, Math.min(a.size, b.size));
}

/** Two "as of" statements this alike report the same thing at two dates. */
const SAME_MEASURE = 0.6;

export function classifyArticle(a: CandidateArticle, today: string): ListedClaim[] {
  const recent = a.c.filter((c) => /\bas (?:of|at)\b/i.test(c.s) && isRecentSnapshot(c.s, today)).map((c) => contentWords(c.s));
  const newerCensus = a.c.some((c) => /\bcensus\b/i.test(c.s) && /\b202[0-6]\b/.test(c.s));
  const out: ListedClaim[] = [];
  for (const c of a.c) {
    const claim = classifySentence({ text: c.s, heading: c.h, previous: c.p, next: c.n, title: a.t, subject: `${a.sd}. ${a.lead}` }, today);
    if (!claim) continue;
    if (newerCensus && claim.kind.startsWith("dated") && /\b(?:census|population|households|residents|inhabitants)\b/i.test(c.s)) continue;
    if (claim.kind.startsWith("dated") && recent.length > 0) {
      const words = contentWords(c.s);
      if (recent.some((r) => overlap(words, r) >= SAME_MEASURE)) continue;
    }
    out.push({
      pageId: a.id, title: a.t, revisionId: a.rev, index: c.i, sentence: c.s, heading: c.h, previous: c.p, next: c.n,
      ...claim,
      livingPerson: a.lp === 1, disputed: a.dp === 1, tagged: c.u === 1, list: c.l === 1,
      shortDescription: a.sd, lead: a.lead, refs: c.r,
    });
  }
  return out;
}
