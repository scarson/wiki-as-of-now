// ABOUTME: Query-plan tests — each secondary index is used by the data-layer functions it exists for.
// ABOUTME: Runs the real functions and asks SQLite to explain the exact SQL they prepare, so a query edit that loses its index fails here.
import { describe, it, expect } from "vitest";
import { freshTestDb } from "../helpers/db";
import { betterSqliteExecutor } from "../../src/db/local-db";
import type { SqlExecutor } from "../../src/db/client";
import { getCandidatesByPageId, insertCandidates, upsertArticle } from "../../src/db/articles";
import { selectEasyWinPageIds, selectIndeterminatePageIds } from "../../src/db/eligibility-verdicts";
import { countPacksForUserOnDay, countPacksGlobalOnDay } from "../../src/db/quota-ledger";
import { countResearchFailuresForUserOnDay, countResearchFailuresOnDay } from "../../src/db/research-failures";
import { selectResearchSeeds } from "../../src/queue/seed";
import type { StaleCandidate } from "../../src/domain/types";

/** The plan SQLite chose for each statement `run` prepares, in order, one string per statement. */
async function plansOf(run: (db: SqlExecutor) => Promise<unknown>): Promise<string[]> {
  const raw = freshTestDb();
  const inner = betterSqliteExecutor(raw);
  await upsertArticle(inner, { pageId: 42, title: "T", revisionId: 100, fetchedAt: "2026-12-22T00:00:00.000Z" });
  const plans: string[] = [];
  await run({
    prepare: (sql) => {
      const unboundParams = Array(sql.split("?").length - 1).fill(null);
      const steps = raw.prepare<unknown[], { detail: string }>(`EXPLAIN QUERY PLAN ${sql}`).all(...unboundParams);
      plans.push(steps.map((s) => s.detail).join("\n"));
      return inner.prepare(sql);
    },
    batch: (statements) => inner.batch(statements),
  });
  return plans;
}

const CLAIM: StaleCandidate = {
  sentenceText: "The fleet will reach full strength.",
  sectionHeading: "History",
  year: 2017,
  marker: "will",
  score: { temporalRisk: 9, futureTenseConfidence: 1, suppression: 0, total: 10 },
  explanation: "Future-tense claim anchored to 2017.",
  sectionIndex: 1,
  sentenceIndex: 0,
  surroundingText: null,
};

describe("stale_candidates_page_id", () => {
  it("serves getCandidatesByPageId", async () => {
    const plans = await plansOf((db) => getCandidatesByPageId(db, 42));
    expect(plans).toEqual([
      expect.stringContaining("SEARCH stale_candidates USING INDEX stale_candidates_page_id (page_id=?)"),
    ]);
  });

  it("serves every page-scoped statement of insertCandidates", async () => {
    const [maxId, ...pageScoped] = await plansOf((db) => insertCandidates(db, 42, 100, [CLAIM]));
    expect(maxId).toBe("SEARCH stale_candidates");
    expect(pageScoped).toHaveLength(4); // stored ids, mark unmatched, one claim, delete unmatched
    for (const plan of pageScoped) {
      expect(plan).toMatch(/SEARCH stale_candidates USING (?:COVERING )?INDEX stale_candidates_page_id \(page_id=\?/);
    }
  });

  it.each([
    ["selectEasyWinPageIds", selectEasyWinPageIds],
    ["selectIndeterminatePageIds", selectIndeterminatePageIds],
  ])("serves the has-a-candidate check of %s", async (_name, select) => {
    const [plan] = await plansOf((db) => select(db, "gate-1"));
    expect(plan).toContain("USING COVERING INDEX stale_candidates_page_id (page_id=?)");
  });

  it("gives selectResearchSeeds its page order without sorting the whole table", async () => {
    const [plan] = await plansOf((db) => selectResearchSeeds(db, { gateVersion: "gate-1", limit: 10, now: "2026-12-22T00:00:00.000Z" }));
    expect(plan).toContain("USING INDEX stale_candidates_page_id");
    expect(plan).not.toContain("USE TEMP B-TREE FOR ORDER BY");
  });
});

describe("quota_ledger_day_user", () => {
  it("serves countPacksGlobalOnDay from the index alone", async () => {
    const plans = await plansOf((db) => countPacksGlobalOnDay(db, "2026-12-22"));
    expect(plans).toEqual(["SEARCH quota_ledger USING COVERING INDEX quota_ledger_day_user (<expr>=?)"]);
  });

  it("serves countPacksForUserOnDay from the index alone", async () => {
    const plans = await plansOf((db) => countPacksForUserOnDay(db, "u1", "2026-12-22"));
    expect(plans).toEqual(["SEARCH quota_ledger USING COVERING INDEX quota_ledger_day_user (<expr>=? AND user_id=?)"]);
  });
});

describe("research_failures_day_user", () => {
  it("serves countResearchFailuresOnDay", async () => {
    const plans = await plansOf((db) => countResearchFailuresOnDay(db, "2026-12-22"));
    expect(plans).toEqual(["SEARCH research_failures USING COVERING INDEX research_failures_day_user (utc_day=?)"]);
  });

  it("serves countResearchFailuresForUserOnDay", async () => {
    const plans = await plansOf((db) => countResearchFailuresForUserOnDay(db, "u_alice", "2026-12-22"));
    expect(plans).toEqual(["SEARCH research_failures USING COVERING INDEX research_failures_day_user (utc_day=? AND user_id=?)"]);
  });
});
