// ABOUTME: Tests for the easy-win lane (src/ingest/easy-win-lane.ts): Stage-1 pre-filter + Stage-2 re-fetch/re-run-gate.
// ABOUTME: Exercises the positive allowlist and every per-page outcome; fail-OPEN guards assert exclusion strictly.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lookupAndPersist } from "../../src/ingest/lookup";
import { getEasyWinLane, DEFAULT_MAX_PAGES, DEFAULT_FETCH_TIMEOUT_MS } from "../../src/ingest/easy-win-lane";
import { selectEasyWinPageIds } from "../../src/db/eligibility-verdicts";
import { makeAuditLog } from "../../src/db/audit-log";
import type { FetchLike } from "../../src/ingest/wikimedia";
import { freshTestExecutor } from "../helpers/db";
import { GATE_VERSION } from "../../src/safelane/eligibility";
import { evaluatePersistedEligibility } from "../../src/safelane/persisted-eligibility";
import { selectResearchSeeds } from "../../src/queue/seed";
import type { SqlExecutor } from "../../src/db/client";

const PAGE_ID = 60758751;
const REVISION_ID = 1357951754;
const FIXTURE = readFileSync("test/fixtures/artemis_program.wikitext", "utf8");
const AS_OF = 2026;
const NOW = new Date("2026-06-06T00:00:00Z");
const OLD_TS = "2020-01-01T00:00:00Z"; // far in the past → freshness never fires

/** Builds an Action-API JSON envelope for one resolved page. */
function envelope(opts: {
  pageId: number;
  title: string;
  revisionId: number;
  ns?: number;
  content?: string;
  timestamp?: string;
  categories?: { ns: number; title: string }[];
  warningsCategories?: boolean;
  missing?: boolean;
}) {
  const page: Record<string, unknown> = {
    pageid: opts.pageId,
    ns: opts.ns ?? 0,
    title: opts.title,
  };
  if (opts.missing) {
    page.missing = true;
  } else {
    page.revisions = [
      {
        revid: opts.revisionId,
        parentid: 1,
        timestamp: opts.timestamp ?? OLD_TS,
        slots: { main: { content: opts.content ?? FIXTURE } },
      },
    ];
    if (opts.categories !== undefined) page.categories = opts.categories;
  }
  const body: Record<string, unknown> = { query: { pages: [page] } };
  if (opts.warningsCategories) body.warnings = { categories: {} };
  return body;
}

/** A FetchLike serving one fixed envelope regardless of the requested title. */
function singleFetch(body: unknown): FetchLike {
  return async () => ({ ok: true, status: 200, json: async () => body });
}

/** An easy-win seed fetch for the page above (used to seed the article/candidates/verdict via lookup). */
const seedFetch: FetchLike = singleFetch(
  envelope({ pageId: PAGE_ID, title: "Artemis program", revisionId: REVISION_ID })
);

/** Routes a lane re-fetch by the `titles=` URL param to a per-title envelope body. */
function routedFetch(byTitle: Record<string, unknown>): FetchLike {
  return async (input: string) => {
    const url = new URL(input);
    const title = url.searchParams.get("titles") ?? "";
    const body = byTitle[title];
    if (body === undefined) throw new Error(`routedFetch: no envelope for title "${title}"`);
    return { ok: true, status: 200, json: async () => body };
  };
}

async function seedEasyWin(exec: SqlExecutor): Promise<void> {
  await lookupAndPersist(exec, "Artemis program", { fetchFn: seedFetch, asOfYear: AS_OF, now: NOW });
}

async function laneAuditRows(exec: SqlExecutor) {
  const rows = await makeAuditLog(exec).read();
  return rows.filter(r => r.eventType === "article.eligibility.revalidated");
}

describe("getEasyWinLane", () => {
  it("considers a page once if a concurrent lookup changes its eligibility", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);
    const [lane] = await Promise.all([
      getEasyWinLane(exec, { fetchFn: seedFetch, now: NOW }),
      exec.prepare(`UPDATE eligibility_verdicts SET eligibility = 'human_only', reasons_json = '["metadata_unavailable"]'`).run(),
    ]);
    expect(lane.items.map(item => item.pageId)).toEqual([PAGE_ID]);
  });

  it("requires live revalidation of gate 1.0.0 approvals before manual or scheduled research", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);
    await exec.prepare("UPDATE eligibility_verdicts SET gate_version = '1.0.0'").run();
    await exec.prepare("UPDATE stale_candidates SET detector_version = '1.0.0', sentence_text = 'superseded claim'").run();
    const eligibility = () => evaluatePersistedEligibility(exec, PAGE_ID, REVISION_ID);
    const seeds = () => selectResearchSeeds(exec, { gateVersion: GATE_VERSION, limit: 1, now: NOW.toISOString() });
    expect((await eligibility()).eligibility).toBe("human_only");
    expect(await seeds()).toEqual([]);
    await exec.prepare(readFileSync("migrations/0014_recheck_eligibility.sql", "utf8")).run();
    expect((await eligibility()).eligibility).toBe("human_only");
    expect(await seeds()).toEqual([]);
    const lane = await getEasyWinLane(exec, { fetchFn: seedFetch, now: NOW });
    expect(lane.items.map(item => item.pageId)).toEqual([PAGE_ID]);
    expect((await eligibility()).eligibility).toBe("easy_win");
    const selected = await seeds();
    expect(selected).toHaveLength(1);
    expect(selected[0].input.claimText).not.toBe("superseded claim");
  });

  it("skips a page whose candidates all disappear on detector revalidation", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);
    await exec.prepare("UPDATE stale_candidates SET detector_version = '1.0.0'").run();
    const fetchFn = singleFetch(envelope({ pageId: PAGE_ID, title: "Artemis program",
      revisionId: REVISION_ID, content: "The mission ended in 2021." }));
    const lane = await getEasyWinLane(exec, { fetchFn, now: NOW });
    expect(lane.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "no_candidates" }]);
    expect(lane.items).toEqual([]);
    expect(await selectResearchSeeds(exec, { gateVersion: GATE_VERSION, limit: 1, now: NOW.toISOString() })).toEqual([]);
  });

  it("surfaces a page whose re-fetch is still easy-win at the same revision", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);

    const result = await getEasyWinLane(exec, {
      fetchFn: seedFetch, // identical envelope: same page, same revision, no BLP
      now: NOW,
    });

    expect(result.summary.surfaced).toBe(1);
    expect(result.summary.considered).toBe(1);
    expect(result.summary.skipped).toEqual([]);
    expect(result.items).toHaveLength(1);
    const item = result.items[0];
    expect(item.pageId).toBe(PAGE_ID);
    expect(item.title).toBe("Artemis program");
    expect(item.revisionId).toBe(REVISION_ID);
    expect(item.candidates.length).toBeGreaterThan(0);
    item.candidates.forEach(c => {
      expect(c.pageId).toBe(PAGE_ID);
      expect(c.sourceRevisionId).toBe(REVISION_ID);
    });

    const audits = await laneAuditRows(exec);
    expect(audits).toHaveLength(1);
    expect(audits[0].payload).toMatchObject({ pageId: PAGE_ID, outcome: "surfaced", eligibility: "easy_win" });
    // identifiers/codes only — no title or content
    expect(JSON.stringify(audits[0].payload)).not.toMatch(/Artemis|will|expected|scheduled/);
  });

  it("EXCLUDES a page whose re-fetch is now BLP-present, refreshing the verdict to human_only", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);

    const blpBody = envelope({
      pageId: PAGE_ID,
      title: "Artemis program",
      revisionId: REVISION_ID,
      categories: [{ ns: 14, title: "Category:Living people" }],
    });

    const result = await getEasyWinLane(exec, { fetchFn: singleFetch(blpBody), now: NOW });

    // MUST-NOT-WEAKEN: page is NOT surfaced.
    expect(result.items).toHaveLength(0);
    expect(result.summary.surfaced).toBe(0);
    expect(result.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "demoted" }]);

    // The persisted verdict for the same revision was overwritten to human_only(blp_category).
    const verdicts = await exec
      .prepare("SELECT eligibility, reasons_json FROM eligibility_verdicts WHERE page_id = ? AND revision_id = ? AND gate_version = ?")
      .bind(PAGE_ID, REVISION_ID, GATE_VERSION)
      .all<{ eligibility: string; reasons_json: string }>();
    expect(verdicts).toHaveLength(1);
    expect(verdicts[0].eligibility).toBe("human_only");
    expect(JSON.parse(verdicts[0].reasons_json)).toContain("blp_category");

    // And Stage-1 no longer selects it (self-heal via the overwrite).
    expect(await selectEasyWinPageIds(exec, GATE_VERSION)).not.toContain(PAGE_ID);

    const audits = await laneAuditRows(exec);
    expect(audits).toHaveLength(1);
    expect(audits[0].payload).toMatchObject({ pageId: PAGE_ID, outcome: "demoted", eligibility: "human_only" });
  });

  it("EXCLUDES a page whose re-fetch BLP probe is unknown (metadata_unavailable)", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);

    const unknownBody = envelope({
      pageId: PAGE_ID,
      title: "Artemis program",
      revisionId: REVISION_ID,
      warningsCategories: true, // → blpProbe "unknown"
    });

    const result = await getEasyWinLane(exec, { fetchFn: singleFetch(unknownBody), now: NOW });

    // MUST-NOT-WEAKEN: fail-CLOSED on the metadata_unavailable case — not surfaced.
    expect(result.items).toHaveLength(0);
    expect(result.summary.surfaced).toBe(0);
    expect(result.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "demoted" }]);

    const audits = await laneAuditRows(exec);
    expect(audits).toHaveLength(1);
    expect(audits[0].payload).toMatchObject({ pageId: PAGE_ID, outcome: "demoted", eligibility: "human_only" });
    expect((audits[0].payload as { reasons: string[] }).reasons).toContain("metadata_unavailable");
  });

  describe("recovery from an indeterminate category probe", () => {
    const page = { pageId: PAGE_ID, title: "Artemis program", revisionId: REVISION_ID };
    const warned = singleFetch(envelope({ ...page, warningsCategories: true }));

    it("re-checks the page on the next read and surfaces it once the full gate passes; research stays closed until then", async () => {
      const exec = freshTestExecutor();
      await seedEasyWin(exec);

      await getEasyWinLane(exec, { fetchFn: warned, now: NOW });
      // MUST-NOT-WEAKEN: while the probe is unconfirmed the stored verdict is closed to the enqueue gate.
      expect(await evaluatePersistedEligibility(exec, PAGE_ID, REVISION_ID)).toEqual({
        eligibility: "human_only",
        reasons: ["metadata_unavailable"],
      });

      const recovered = await getEasyWinLane(exec, { fetchFn: seedFetch, now: NOW });
      expect(recovered.items.map(i => i.pageId)).toEqual([PAGE_ID]);
      expect(await evaluatePersistedEligibility(exec, PAGE_ID, REVISION_ID)).toEqual({ eligibility: "easy_win", reasons: [] });
    });

    it("stays excluded, and is not re-checked again, when the re-check finds a real exclusion", async () => {
      const exec = freshTestExecutor();
      await seedEasyWin(exec);
      await getEasyWinLane(exec, { fetchFn: warned, now: NOW });

      const blp = singleFetch(envelope({ ...page, categories: [{ ns: 14, title: "Category:Living people" }] }));
      const recheck = await getEasyWinLane(exec, { fetchFn: blp, now: NOW });
      expect(recheck.items).toEqual([]);
      expect(recheck.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "demoted" }]);

      const after = await getEasyWinLane(exec, { fetchFn: seedFetch, now: NOW });
      expect(after.summary.considered).toBe(0);
    });

    it("gives confirmed easy-win pages the lane slots first", async () => {
      const exec = freshTestExecutor();
      await seedEasyWin(exec);
      await getEasyWinLane(exec, { fetchFn: warned, now: NOW });
      const sibling = { pageId: PAGE_ID + 100, title: "Europa Clipper", revisionId: REVISION_ID + 100 };
      const siblingFetch = singleFetch(envelope(sibling));
      await lookupAndPersist(exec, sibling.title, { fetchFn: siblingFetch, asOfYear: AS_OF, now: NOW });

      const result = await getEasyWinLane(exec, { fetchFn: siblingFetch, now: NOW, maxPages: 1 });
      expect(result.items.map(i => i.pageId)).toEqual([sibling.pageId]);
      expect(result.summary.deferred).toBe(1);
    });
  });

  it("EXCLUDES a page whose re-fetch resolves to a DIFFERENT pageid (identity mismatch)", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);

    const reboundBody = envelope({
      pageId: PAGE_ID + 1, // rename/redirect bounced the title to a different page
      title: "Artemis program",
      revisionId: REVISION_ID,
    });

    const result = await getEasyWinLane(exec, { fetchFn: singleFetch(reboundBody), now: NOW });

    // MUST-NOT-WEAKEN: identity mismatch → never surface.
    expect(result.items).toHaveLength(0);
    expect(result.summary.surfaced).toBe(0);
    expect(result.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "demoted" }]);

    const audits = await laneAuditRows(exec);
    expect(audits).toHaveLength(1);
    expect(audits[0].payload).toMatchObject({ pageId: PAGE_ID, outcome: "demoted" });
    expect((audits[0].payload as { reasons: string[] }).reasons).toContain("identity_mismatch");
  });

  it("prunes the verdict on an identity mismatch, so the page frees its lane slot and stays closed to research", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);
    let fetches = 0;
    const reboundFetch: FetchLike = async () => {
      fetches += 1;
      return {
        ok: true,
        status: 200,
        json: async () => envelope({ pageId: PAGE_ID + 1, title: "Artemis program", revisionId: REVISION_ID + 7 }),
      };
    };

    await getEasyWinLane(exec, { fetchFn: reboundFetch, now: NOW });
    const second = await getEasyWinLane(exec, { fetchFn: reboundFetch, now: NOW });

    expect(fetches).toBe(1);
    expect(second.summary).toEqual({ considered: 0, surfaced: 0, deferred: 0, skipped: [] });
    expect(await evaluatePersistedEligibility(exec, PAGE_ID, REVISION_ID)).toEqual({
      eligibility: "human_only",
      reasons: ["no_verdict"],
    });
  });

  it("EXCLUDES a page whose re-fetch is a newer revision (revision drift), prunes the stale verdict, leaves articles.revision_id unchanged", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);

    const driftBody = envelope({
      pageId: PAGE_ID,
      title: "Artemis program",
      revisionId: REVISION_ID + 1, // newer live revision; still ns 0, no BLP → re-run easy_win
    });

    const result = await getEasyWinLane(exec, { fetchFn: singleFetch(driftBody), now: NOW });

    // MUST-NOT-WEAKEN: not surfaced; classified as revision_drift.
    expect(result.items).toHaveLength(0);
    expect(result.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "revision_drift" }]);

    // articles.revision_id is UNCHANGED (no reprocessing here).
    const article = await exec
      .prepare("SELECT revision_id FROM articles WHERE page_id = ?")
      .bind(PAGE_ID)
      .all<{ revision_id: number }>();
    expect(article[0].revision_id).toBe(REVISION_ID);

    // The stale (page, stored_revision, gate) verdict was pruned so Stage-1 stops re-selecting.
    expect(await selectEasyWinPageIds(exec, GATE_VERSION)).not.toContain(PAGE_ID);

    const audits = await laneAuditRows(exec);
    expect(audits[0].payload).toMatchObject({ pageId: PAGE_ID, outcome: "revision_drift", eligibility: "easy_win" });
  });

  it("EXCLUDES a gone page (ArticleNotFoundError), deletes its verdict, and still surfaces a healthy sibling", async () => {
    const exec = freshTestExecutor();
    // Seed the primary easy-win page.
    await seedEasyWin(exec);
    // Seed a second, distinct easy-win page.
    const SIBLING_ID = PAGE_ID + 100;
    const SIBLING_REV = REVISION_ID + 100;
    await lookupAndPersist(exec, "Europa Clipper", {
      fetchFn: singleFetch(
        envelope({ pageId: SIBLING_ID, title: "Europa Clipper", revisionId: SIBLING_REV })
      ),
      asOfYear: AS_OF,
      now: NOW,
    });

    const fetchFn = routedFetch({
      "Artemis program": envelope({ pageId: PAGE_ID, title: "Artemis program", revisionId: REVISION_ID, missing: true }),
      "Europa Clipper": envelope({ pageId: SIBLING_ID, title: "Europa Clipper", revisionId: SIBLING_REV }),
    });

    const result = await getEasyWinLane(exec, { fetchFn, now: NOW });

    // The gone page is excluded; the sibling still surfaces (per-page isolation).
    expect(result.summary.skipped).toContainEqual({ pageId: PAGE_ID, outcome: "article_gone" });
    expect(result.items.map(i => i.pageId)).toEqual([SIBLING_ID]);
    expect(result.summary.surfaced).toBe(1);

    // The gone page's stale verdict was deleted → Stage-1 no longer returns it.
    const remaining = await selectEasyWinPageIds(exec, GATE_VERSION);
    expect(remaining).not.toContain(PAGE_ID);
    expect(remaining).toContain(SIBLING_ID);
  });

  it("EXCLUDES a transiently-unavailable page (WikimediaUnavailableError) WITHOUT deleting its verdict; other pages still returned", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);
    const SIBLING_ID = PAGE_ID + 100;
    const SIBLING_REV = REVISION_ID + 100;
    await lookupAndPersist(exec, "Europa Clipper", {
      fetchFn: singleFetch(
        envelope({ pageId: SIBLING_ID, title: "Europa Clipper", revisionId: SIBLING_REV })
      ),
      asOfYear: AS_OF,
      now: NOW,
    });

    const fetchFn: FetchLike = async (input: string) => {
      const title = new URL(input).searchParams.get("titles") ?? "";
      if (title === "Artemis program") {
        return { ok: false, status: 503, json: async () => ({}) }; // → WikimediaUnavailableError
      }
      return {
        ok: true,
        status: 200,
        json: async () => envelope({ pageId: SIBLING_ID, title: "Europa Clipper", revisionId: SIBLING_REV }),
      };
    };

    const result = await getEasyWinLane(exec, { fetchFn, now: NOW });

    expect(result.summary.skipped).toContainEqual({ pageId: PAGE_ID, outcome: "fetch_unavailable" });
    expect(result.items.map(i => i.pageId)).toEqual([SIBLING_ID]);

    // Transient: the verdict row is NOT deleted — Stage-1 still includes the page once reachable.
    expect(await selectEasyWinPageIds(exec, GATE_VERSION)).toContain(PAGE_ID);
    const verdicts = await exec
      .prepare("SELECT 1 AS one FROM eligibility_verdicts WHERE page_id = ? AND revision_id = ? AND gate_version = ?")
      .bind(PAGE_ID, REVISION_ID, GATE_VERSION)
      .all<{ one: number }>();
    expect(verdicts).toHaveLength(1);
  });

  it("treats a hung re-fetch as fetch_unavailable, returns promptly, and produces no unhandled rejection", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);

    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on("unhandledRejection", onUnhandled);

    const neverResolves: FetchLike = () => new Promise(() => {});

    try {
      const start = Date.now();
      const result = await getEasyWinLane(exec, { fetchFn: neverResolves, now: NOW, fetchTimeoutMs: 5 });
      const elapsed = Date.now() - start;

      expect(result.items).toHaveLength(0);
      expect(result.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "fetch_unavailable" }]);
      expect(elapsed).toBeLessThan(1000); // returns promptly, no hang

      // Give any stray microtask/late rejection a tick to surface.
      await new Promise(resolve => setTimeout(resolve, 20));
      expect(unhandled).toEqual([]);

      const audits = await laneAuditRows(exec);
      expect(audits[0].payload).toMatchObject({ pageId: PAGE_ID, outcome: "fetch_unavailable" });
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });

  it("reports summary counts; empty-healthy (no eligible pages) is distinguishable from all-skipped", async () => {
    // Empty-healthy: no pages seeded → nothing eligible.
    const emptyExec = freshTestExecutor();
    const emptyResult = await getEasyWinLane(emptyExec, { fetchFn: seedFetch, now: NOW });
    expect(emptyResult.items).toEqual([]);
    expect(emptyResult.summary).toEqual({ considered: 0, surfaced: 0, deferred: 0, skipped: [] });

    // All-skipped: one eligible page, but the re-fetch demotes it.
    const skippedExec = freshTestExecutor();
    await seedEasyWin(skippedExec);
    const blpBody = envelope({
      pageId: PAGE_ID,
      title: "Artemis program",
      revisionId: REVISION_ID,
      categories: [{ ns: 14, title: "Category:Living people" }],
    });
    const skippedResult = await getEasyWinLane(skippedExec, { fetchFn: singleFetch(blpBody), now: NOW });
    expect(skippedResult.items).toEqual([]);
    expect(skippedResult.summary.considered).toBe(1);
    expect(skippedResult.summary.surfaced).toBe(0);
    expect(skippedResult.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "demoted" }]);
    // Distinguishable: empty-healthy has considered 0 and empty skipped; all-skipped has considered 1 and a populated skipped.
    expect(emptyResult.summary.considered).not.toBe(skippedResult.summary.considered);
  });

  it("caps fan-out at maxPages, defers the rest, and re-fetches only maxPages pages", async () => {
    const exec = freshTestExecutor();
    // Seed two eligible pages.
    await seedEasyWin(exec); // PAGE_ID
    const SECOND_ID = PAGE_ID + 100;
    const SECOND_REV = REVISION_ID + 100;
    await lookupAndPersist(exec, "Europa Clipper", {
      fetchFn: singleFetch(envelope({ pageId: SECOND_ID, title: "Europa Clipper", revisionId: SECOND_REV })),
      asOfYear: AS_OF,
      now: NOW,
    });

    let fetchCalls = 0;
    const countingFetch: FetchLike = async (input: string) => {
      fetchCalls += 1;
      const title = new URL(input).searchParams.get("titles") ?? "";
      const body =
        title === "Europa Clipper"
          ? envelope({ pageId: SECOND_ID, title: "Europa Clipper", revisionId: SECOND_REV })
          : envelope({ pageId: PAGE_ID, title: "Artemis program", revisionId: REVISION_ID });
      return { ok: true, status: 200, json: async () => body };
    };

    const result = await getEasyWinLane(exec, { fetchFn: countingFetch, now: NOW, maxPages: 1 });

    expect(result.summary.considered).toBe(1);
    expect(result.summary.deferred).toBe(1); // total (2) - maxPages (1)
    expect(fetchCalls).toBe(1); // only maxPages pages were re-fetched
    expect(result.summary.surfaced).toBe(1);
  });

  it("EXCLUDES a page that drifted to a newer revision that is now human_only, pruning the stale verdict so Stage-1 self-heals", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec); // (PAGE_ID, REVISION_ID) recorded easy_win, with candidates

    // The live article moved to a newer revision AND a BLP category appeared in it → human_only.
    const driftedBlpBody = envelope({
      pageId: PAGE_ID,
      title: "Artemis program",
      revisionId: REVISION_ID + 1,
      categories: [{ ns: 14, title: "Category:Living people" }],
    });

    const result = await getEasyWinLane(exec, { fetchFn: singleFetch(driftedBlpBody), now: NOW });

    // Excluded (never surfaced); human_only is the dominant exclusion fact → demoted.
    expect(result.items).toHaveLength(0);
    expect(result.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "demoted" }]);

    // The lane never reprocesses, so articles.revision_id is unchanged.
    const article = await exec
      .prepare("SELECT revision_id FROM articles WHERE page_id = ?")
      .bind(PAGE_ID)
      .all<{ revision_id: number }>();
    expect(article[0].revision_id).toBe(REVISION_ID);

    // R3-F8 self-heal: the stale (page, stored_revision, gate) verdict was pruned, so Stage-1 stops
    // re-selecting (and re-fetching) the drifted page every read.
    expect(await selectEasyWinPageIds(exec, GATE_VERSION)).not.toContain(PAGE_ID);
  });

  it("isolates a malformed-response page (WikimediaResponseError) without aborting the lane; a healthy sibling still surfaces", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec); // PAGE_ID
    const SIBLING_ID = PAGE_ID + 100;
    const SIBLING_REV = REVISION_ID + 100;
    await lookupAndPersist(exec, "Europa Clipper", {
      fetchFn: singleFetch(envelope({ pageId: SIBLING_ID, title: "Europa Clipper", revisionId: SIBLING_REV })),
      asOfYear: AS_OF,
      now: NOW,
    });

    const fetchFn: FetchLike = async (input: string) => {
      const title = new URL(input).searchParams.get("titles") ?? "";
      if (title === "Artemis program") {
        // A 200 body carrying an API error → WikimediaResponseError (neither a missing page nor 503/maxlag).
        return { ok: true, status: 200, json: async () => ({ error: { code: "badvalue", info: "unrecognized value" } }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => envelope({ pageId: SIBLING_ID, title: "Europa Clipper", revisionId: SIBLING_REV }),
      };
    };

    const result = await getEasyWinLane(exec, { fetchFn, now: NOW });

    // The malformed page is excluded as fetch_unavailable; the healthy sibling still surfaces (per-page isolation).
    expect(result.summary.skipped).toContainEqual({ pageId: PAGE_ID, outcome: "fetch_unavailable" });
    expect(result.items.map(i => i.pageId)).toEqual([SIBLING_ID]);
    expect(result.summary.surfaced).toBe(1);

    // Transient/unknown cause → the verdict is NOT deleted; Stage-1 still includes the page.
    expect(await selectEasyWinPageIds(exec, GATE_VERSION)).toContain(PAGE_ID);
  });

  it("exposes named, sane defaults for the fan-out cap and per-page timeout", () => {
    expect(DEFAULT_MAX_PAGES).toBe(25);
    expect(DEFAULT_FETCH_TIMEOUT_MS).toBe(10_000);
  });

  // Gap 4 — line 73: a non-fetch error (not WikimediaUnavailableError/WikimediaResponseError/
  // ArticleNotFoundError) is rethrown, never silently swallowed as "fetch_unavailable".
  // This proves the containment boundary is exactly fetch-errors, not all errors.
  it("propagates (rethrows) a non-Wikimedia error from the re-fetch rather than treating it as fetch_unavailable", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);

    // A blank stored title is a data bug, not a fetch failure.
    await exec.prepare("UPDATE articles SET title = ' ' WHERE page_id = ?").bind(PAGE_ID).run();

    await expect(getEasyWinLane(exec, { fetchFn: seedFetch, now: NOW })).rejects.toThrow("title must be a non-empty string");
  });

  it("skips a page whose request fails at the network, keeping its verdict", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);
    const droppedConnection: FetchLike = async () => { throw new TypeError("fetch failed"); };

    const result = await getEasyWinLane(exec, { fetchFn: droppedConnection, now: NOW });

    expect(result.summary.skipped).toEqual([{ pageId: PAGE_ID, outcome: "fetch_unavailable" }]);
    expect(await selectEasyWinPageIds(exec, GATE_VERSION)).toContain(PAGE_ID);
  });

  // Gap (easy-win-lane.ts line 125): options.now ?? new Date() — the default clock path.
  // All other tests inject `now`; this one omits it so the production default executes.
  // We assert structural correctness only — exact eligibility timing is non-deterministic.
  it("uses the default clock (new Date()) when now is omitted", async () => {
    const exec = freshTestExecutor();
    await seedEasyWin(exec);

    // Omit `now` — getEasyWinLane falls back to new Date() at line 125.
    const result = await getEasyWinLane(exec, { fetchFn: seedFetch });

    // The lane ran (considered = 1) and produced a structural result.
    expect(result.summary.considered).toBe(1);
    expect(result.summary.surfaced + result.summary.skipped.length).toBe(1);
  });
});
