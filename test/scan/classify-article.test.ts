// ABOUTME: Tests for article-level evidence: a recent statement about the same thing settles an old one.
// ABOUTME: Uses the compact article shape the dump extractor writes.
import { expect, it } from "vitest";
import { classifyArticle, type CandidateArticle } from "../../src/scan/classify-article";

const article = (...sentences: string[]): CandidateArticle => ({
  id: 1, t: "Exampleton", rev: 2, ts: "", sd: "Town in Poland", lp: 0, dp: 0, ub: 0, lead: "Exampleton is a town.",
  c: sentences.map((s, i) => ({ i: i * 5, s, h: "Demographics", l: 0 as const, p: "", n: "", r: [], u: 0 as const })),
});

it("drops an old value when the article already gives a recent one for the same thing", () => {
  const claims = classifyArticle(article("As of 2011, the town had a population of 1,204 residents.", "As of 2025, the town had a population of 1,150 residents."), "2026-12-28");
  expect(claims).toEqual([]);
});

it("keeps an old value when the recent statement is about something else", () => {
  const claims = classifyArticle(article("As of 2011, the town had a population of 1,204 residents.", "As of 2025, its football club plays in the third division."), "2026-12-28");
  expect(claims.map((c) => c.sentence)).toEqual(["As of 2011, the town had a population of 1,204 residents."]);
});

it("drops an old census figure when the article reports a newer census in any words", () => {
  const claims = classifyArticle(article("As of the census of 2000, there were 754 people and 373 households.", "The 2020 census counted 811 people, up from 754, as expected."), "2026-12-28");
  expect(claims).toEqual([]);
});
