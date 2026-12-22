// ABOUTME: Workers-pool tests for ingest persistence on real D1 — atomic replace semantics under overlapping writers.
// ABOUTME: Complements the better-sqlite3 tests: proves the batches behave the same on the production engine.
import { describe, it, expect } from "vitest";
import { d1Executor } from "../../src/db/client";
import { getCandidatesByPageId, insertCandidates, upsertArticle } from "../../src/db/articles";
import type { StaleCandidate } from "../../src/domain/types";
import { getOrRefreshSeedList } from "../../src/ingest/seed-topics";
import { testEnv } from "./test-env";

const db = d1Executor(testEnv.DB);

describe("seed-list refresh on D1", () => {
  it("overlapping refreshes both succeed and leave one complete list", async () => {
    const deps = {
      now: new Date("2026-06-13T12:00:00Z"),
      fetchCategoryMembers: async () => ["Alpha", "Beta", "Gamma"].map((title, i) => ({ pageId: i + 1, title })),
      fetchPageviewCount: async () => 10,
    };
    const reads = await Promise.all([
      getOrRefreshSeedList(db, "military-procurement", deps),
      getOrRefreshSeedList(db, "military-procurement", deps),
    ]);
    for (const read of reads) {
      expect(read.state).toBe("found");
      if (read.state === "found") expect(read.entries.map((e) => e.rank)).toEqual([1, 2, 3]);
    }
  });
});

describe("candidate replacement on D1", () => {
  const claim = (sentenceText: string): StaleCandidate => ({
    sentenceText,
    sectionHeading: "History",
    year: 2017,
    marker: "will",
    score: { temporalRisk: 9, futureTenseConfidence: 1, suppression: 0, total: 10 },
    explanation: "Future-tense claim anchored to 2017.",
    sectionIndex: 1,
    sentenceIndex: 0,
    surroundingText: null,
  });

  it("overlapping captures store each claim once, and a re-capture keeps the ids of unchanged claims", async () => {
    await upsertArticle(db, { pageId: 42, title: "T", revisionId: 100, fetchedAt: "2026-06-05T00:00:00.000Z" });
    const set = [claim("a"), claim("b")];
    await Promise.all([insertCandidates(db, 42, 100, set), insertCandidates(db, 42, 100, set)]);
    const before = await getCandidatesByPageId(db, 42);
    expect(before.map((c) => c.sentenceText)).toEqual(["a", "b"]);

    await insertCandidates(db, 42, 200, [claim("b"), claim("c")]);
    const after = await getCandidatesByPageId(db, 42);
    expect(after.map((c) => [c.sentenceText, c.sourceRevisionId])).toEqual([["b", 200], ["c", 200]]);
    expect(after[0].id).toBe(before[1].id);
    expect(after[1].id).toBeGreaterThan(before[1].id);
  });
});
