// ABOUTME: Applies the sentence rules across one article's candidate sentences, using article-level evidence.
// ABOUTME: Deterministic; turns extracted candidates into list entries that carry their page and location.
import { classifySentence, type ExpiredKind } from "../detector/expired";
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

export function classifyArticle(a: CandidateArticle, today: string): ListedClaim[] {
  const out: ListedClaim[] = [];
  for (const c of a.c) {
    const claim = classifySentence({ text: c.s, heading: c.h, previous: c.p, next: c.n, title: a.t, subject: `${a.sd} ${a.lead}` }, today);
    if (!claim) continue;
    out.push({
      pageId: a.id, title: a.t, revisionId: a.rev, index: c.i, sentence: c.s, heading: c.h, previous: c.p, next: c.n,
      ...claim,
      livingPerson: a.lp === 1, disputed: a.dp === 1, tagged: c.u === 1, list: c.l === 1,
      shortDescription: a.sd, lead: a.lead, refs: c.r,
    });
  }
  return out;
}
