// ABOUTME: Workers-pool tests for ingest persistence on real D1 — atomic replace semantics under overlapping writers.
// ABOUTME: Complements the better-sqlite3 tests: proves the batches behave the same on the production engine.
import { describe, it, expect } from "vitest";
import { d1Executor } from "../../src/db/client";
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
