// ABOUTME: Workers-pool integration tests — proves the research worker against REAL Miniflare D1 + Queues.
// ABOUTME: Covers happy-path delivery + atomic pack+audit commit on real D1, and scheduled() seed enqueue.
import { describe, it, expect, vi } from "vitest";
import worker from "../../workers/research/index";
import { testEnv } from "./test-env";
import { d1Executor } from "../../src/db/client";
import { upsertArticle } from "../../src/db/articles";
import { upsertVerdict } from "../../src/db/eligibility-verdicts";
import { computeClaimKey, getPack } from "../../src/db/research-packs";
import { makeAuditLog } from "../../src/db/audit-log";
import { countPacksForUserOnDay, countPacksGlobalOnDay, insertQuotaEntryStatement } from "../../src/db/quota-ledger";
import { recordResearchFailure } from "../../src/db/research-failures";
import { upsertUser } from "../../src/db/users";
import { utcDayKey } from "../../src/quota/reconcile";
import { GATE_VERSION } from "../../src/safelane/eligibility";
import type { ResearchMessage } from "../../src/queue/research-jobs";

const workerEnv = { DB: testEnv.DB, RESEARCH_QUEUE: testEnv.RESEARCH_QUEUE, AI: testEnv.AI };

const PAGE_ID = 4242;
const REV_ID = 9001;
const SECTION = "History";
const SENTENCE = "The fleet will reach full strength by 2025.";
const YEAR = 2025;

/** Build a faithful single-message MessageBatch for the queue handler with ack/retry spies. */
function makeBatch(body: ResearchMessage) {
  const message = { id: "msg-1", timestamp: new Date(), body, attempts: 1, ack: vi.fn(), retry: vi.fn() };
  const batch = { queue: "research", messages: [message], ackAll: vi.fn(), retryAll: vi.fn() };
  return { batch, message };
}

const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;

describe("research worker — queue handler on real Miniflare D1", () => {
  it("acknowledges delayed work without recreating a deleted profile or spending on another run", async () => {
    const db = d1Executor(testEnv.DB);
    const pageId = 4379;
    const now = new Date().toISOString();
    const userId = "u_deleted";
    await upsertArticle(db, { pageId, title: "Test", revisionId: REV_ID, fetchedAt: now });
    await upsertVerdict(db, { pageId, revisionId: REV_ID, gateVersion: GATE_VERSION, eligibility: "easy_win", reasons: [], evaluatedAt: now });
    await upsertUser(db, { userId, identityProvider: "google", identitySubject: userId, email: "test@example.org", createdAt: now });
    const claimKey = await computeClaimKey(pageId, SECTION, SENTENCE, YEAR);
    const { batch, message } = makeBatch({
      pageId, sourceRevisionId: REV_ID, claimKey, userId,
      input: { claimText: SENTENCE, sectionHeading: SECTION, year: YEAR, sourceRevisionId: REV_ID },
    });
    await db.prepare("DELETE FROM users WHERE user_id = ?").bind(userId).run();
    await worker.queue(batch as unknown as MessageBatch<ResearchMessage>, workerEnv, ctx);
    expect(message.ack).toHaveBeenCalledOnce();
    expect(await db.prepare("SELECT user_id FROM users WHERE user_id = ?").bind(userId).all()).toEqual([]);
    expect((await getPack(db, claimKey, REV_ID)).state).toBe("not_found");
    expect(await db.prepare("SELECT id FROM research_failures WHERE user_id = ?").bind(userId).all()).toEqual([]);
  });

  it.each(["obsolete", "demoted", "superseded"])("drops delayed work before counting a run when approval is %s", async (state) => {
    const db = d1Executor(testEnv.DB);
    const pageId = 4321;
    const now = new Date().toISOString();
    await upsertArticle(db, { pageId, title: "Test", revisionId: state === "superseded" ? REV_ID + 1 : REV_ID, fetchedAt: now });
    await upsertVerdict(db, {
      pageId, revisionId: REV_ID, gateVersion: state === "obsolete" ? "1.0.0" : GATE_VERSION,
      eligibility: state === "demoted" ? "human_only" : "easy_win", reasons: [], evaluatedAt: now,
    });
    const claimKey = await computeClaimKey(pageId, SECTION, SENTENCE, YEAR);
    const { batch, message } = makeBatch({
      pageId, sourceRevisionId: REV_ID, claimKey,
      input: { claimText: SENTENCE, sectionHeading: SECTION, year: YEAR, sourceRevisionId: REV_ID },
    });
    await worker.queue(batch as unknown as MessageBatch<ResearchMessage>, workerEnv, ctx);
    expect(message.ack).toHaveBeenCalledOnce();
    expect((await getPack(db, claimKey, REV_ID)).state).toBe("not_found");
    expect(await db.prepare("SELECT id FROM research_failures WHERE claim_key = ?").bind(claimKey).all()).toEqual([]);
    expect(await makeAuditLog(db).read()).toContainEqual(expect.objectContaining({
      eventType: "research.ineligible", payload: { claimKey, gateVersion: GATE_VERSION },
    }));
  });

  it("happy-path delivery: a seeded claim is consumed → stub no_proposals pack + completion audit land atomically in real D1", async () => {
    const db = d1Executor(testEnv.DB);
    await upsertArticle(db, { pageId: PAGE_ID, title: "Test Article", revisionId: REV_ID, fetchedAt: new Date().toISOString() });
    await upsertVerdict(db, { pageId: PAGE_ID, revisionId: REV_ID, gateVersion: GATE_VERSION, eligibility: "easy_win", reasons: [], evaluatedAt: new Date().toISOString() });

    const claimKey = await computeClaimKey(PAGE_ID, SECTION, SENTENCE, YEAR);
    const body: ResearchMessage = {
      claimKey,
      pageId: PAGE_ID,
      sourceRevisionId: REV_ID,
      input: { claimText: SENTENCE, sectionHeading: SECTION, year: YEAR, sourceRevisionId: REV_ID },
    };
    const { batch, message } = makeBatch(body);

    await worker.queue(batch as unknown as MessageBatch<ResearchMessage>, workerEnv, ctx);

    // The message was acked (terminal success), not retried.
    expect(message.ack).toHaveBeenCalledTimes(1);
    expect(message.retry).not.toHaveBeenCalled();

    // The pack landed in REAL D1 (stub → no_proposals terminal pack).
    const read = await getPack(db, claimKey, REV_ID);
    expect(read.state).toBe("found");
    if (read.state === "found") {
      expect(read.pack.status).toBe("no_proposals");
      expect(read.pack.modelVersion).toBe("fake-provider/0");
    }

    // The completion audit row landed in the SAME real D1 (atomic commit proven on D1, not just better-sqlite3).
    const rows = await makeAuditLog(db).read();
    const completed = rows.filter((r) => r.eventType === "research.completed" && (r.payload as { claimKey?: string }).claimKey === claimKey);
    expect(completed).toHaveLength(1);
  });
});

describe("research worker — genuine failure maps to retry() on real D1 (no production seam)", () => {
  it("a claim whose pageId has no parent article: the message is retried before research, nothing persisted", async () => {
    // Induce a GENUINE failure with real components (an absent parent article), NOT a contrived
    // production test-seam. The real DLQ *routing* after max_retries is exercised by the Node-pool
    // faithful-fake (process-batch.test.ts) + manual `wrangler` verification; end-to-end
    // redelivery-to-DLQ after max_retries is a named test residual — see
    // docs/plans/2026-06-07-research-queue-transport-plan.md §Discoveries.
    const db = d1Executor(testEnv.DB);
    const ORPHAN_PAGE_ID = 999999; // deliberately absent from articles
    const claimKey = await computeClaimKey(ORPHAN_PAGE_ID, SECTION, SENTENCE, YEAR);
    const body: ResearchMessage = {
      claimKey,
      pageId: ORPHAN_PAGE_ID,
      sourceRevisionId: REV_ID,
      input: { claimText: SENTENCE, sectionHeading: SECTION, year: YEAR, sourceRevisionId: REV_ID },
    };
    const { batch, message } = makeBatch(body);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    await worker.queue(batch as unknown as MessageBatch<ResearchMessage>, workerEnv, ctx);

    // The missing parent → retry() (transient signal), never ack().
    expect(message.retry).toHaveBeenCalledTimes(1);
    expect(message.ack).not.toHaveBeenCalled();
    // A codes-only retry warn fired (no claim text leaked).
    expect(warnSpy).toHaveBeenCalled();
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(SENTENCE);
    warnSpy.mockRestore();

    // Atomic: neither the pack nor a completion audit persisted in real D1.
    const read = await getPack(db, claimKey, REV_ID);
    expect(read.state).toBe("not_found");
    const rows = await makeAuditLog(db).read();
    const completed = rows.filter((r) => r.eventType === "research.completed" && (r.payload as { claimKey?: string }).claimKey === claimKey);
    expect(completed).toHaveLength(0);
  });
});

describe("research worker — scheduled handler on real Miniflare D1 + Queue", () => {
  it("scheduled() enqueues the selected easy-win seed(s) to RESEARCH_QUEUE", async () => {
    const db = d1Executor(testEnv.DB);
    const PID = 7777;
    const RID = 5005;
    await upsertArticle(db, { pageId: PID, title: "Seedable", revisionId: RID, fetchedAt: new Date().toISOString() });
    await upsertVerdict(db, { pageId: PID, revisionId: RID, gateVersion: GATE_VERSION, eligibility: "easy_win", reasons: [], evaluatedAt: new Date().toISOString() });
    await db
      .prepare("INSERT INTO stale_candidates (page_id, section_heading, sentence_text, year, marker, score, explanation, detector_version, source_revision_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(PID, "Plans", "The base will open by 2024.", 2024, "will", 1.0, "e", "1.0.0", RID)
      .run();

    // Spy on the real queue's sendBatch to observe what scheduled() enqueues.
    const sendBatchSpy = vi.spyOn(testEnv.RESEARCH_QUEUE, "sendBatch");

    const controller = { scheduledTime: Date.now(), cron: "", noRetry: () => {} } as unknown as ScheduledController;
    await worker.scheduled(controller, workerEnv, ctx);

    expect(sendBatchSpy).toHaveBeenCalled();
    const enqueued = sendBatchSpy.mock.calls.flatMap((call) => call[0] as { body: ResearchMessage }[]);
    const keys = enqueued.map((m) => m.body.claimKey);
    const expectedKey = await computeClaimKey(PID, "Plans", "The base will open by 2024.", 2024);
    expect(keys).toContain(expectedKey);
    sendBatchSpy.mockRestore();
  });

  it("scheduled() seeds no more claims than today's remaining quota, and none once it is spent", async () => {
    const db = d1Executor(testEnv.DB);
    const PID = 7878;
    const RID = 6006;
    await upsertArticle(db, { pageId: PID, title: "Many claims", revisionId: RID, fetchedAt: new Date().toISOString() });
    await upsertVerdict(db, { pageId: PID, revisionId: RID, gateVersion: GATE_VERSION, eligibility: "easy_win", reasons: [], evaluatedAt: new Date().toISOString() });
    for (let i = 0; i < 6; i++) {
      await db
        .prepare("INSERT INTO stale_candidates (page_id, section_heading, sentence_text, year, marker, score, explanation, detector_version, source_revision_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .bind(PID, "Plans", `Phase ${i} will open by 2024.`, 2024, "will", 1.0, "e", "1.0.0", RID)
        .run();
    }
    const spent = await countPacksForUserOnDay(db, "u_admin", utcDayKey(new Date().toISOString()));
    const sendBatchSpy = vi.spyOn(testEnv.RESEARCH_QUEUE, "sendBatch");
    const controller = { scheduledTime: Date.now(), cron: "", noRetry: () => {} } as unknown as ScheduledController;
    const seededCount = () => sendBatchSpy.mock.calls.flatMap((call) => call[0] as unknown[]).length;

    await worker.scheduled(controller, { ...workerEnv, QUOTA_PER_USER_DAILY: String(spent + 3) }, ctx);
    expect(seededCount()).toBe(3);

    sendBatchSpy.mockClear();
    await upsertUser(db, { userId: "u_admin", identityProvider: "admin", identitySubject: "admin", email: "admin@localhost", createdAt: new Date().toISOString() });
    await insertQuotaEntryStatement(db, { claimKey: "c".repeat(64), sourceRevisionId: RID, userId: "u_admin", evaluatedAt: new Date().toISOString(), neurons: 0, braveQueryCount: 0 }).run();
    await worker.scheduled(controller, { ...workerEnv, QUOTA_PER_USER_DAILY: String(spent + 1) }, ctx);
    expect(seededCount()).toBe(0);
    sendBatchSpy.mockRestore();
  });

  it("scheduled() seeds nothing once today's failed runs have used up their budget", async () => {
    const db = d1Executor(testEnv.DB);
    const PID = 7979;
    const RID = 6106;
    await upsertArticle(db, { pageId: PID, title: "Unreachable", revisionId: RID, fetchedAt: new Date().toISOString() });
    await upsertVerdict(db, { pageId: PID, revisionId: RID, gateVersion: GATE_VERSION, eligibility: "easy_win", reasons: [], evaluatedAt: new Date().toISOString() });
    await db
      .prepare("INSERT INTO stale_candidates (page_id, section_heading, sentence_text, year, marker, score, explanation, detector_version, source_revision_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(PID, "Plans", "The port will open by 2024.", 2024, "will", 1.0, "e", "1.0.0", RID)
      .run();
    const sendBatchSpy = vi.spyOn(testEnv.RESEARCH_QUEUE, "sendBatch");
    const controller = { scheduledTime: Date.now(), cron: "", noRetry: () => {} } as unknown as ScheduledController;
    const today = utcDayKey(new Date().toISOString());
    const globalCap = (await countPacksGlobalOnDay(db, today)) + 5; // the pack caps have room throughout
    const caps = { QUOTA_PER_USER_DAILY: "1000", QUOTA_GLOBAL_DAILY: String(globalCap) };

    await worker.scheduled(controller, { ...workerEnv, ...caps }, ctx);
    expect(sendBatchSpy).toHaveBeenCalled();

    sendBatchSpy.mockClear();
    const claim = { claimKey: "d".repeat(64), sourceRevisionId: 1, pageId: 1, sectionHeading: "S", sentenceText: "s", year: 2020 };
    for (let i = 0; i < globalCap; i++) await recordResearchFailure(db, claim, "u_someone", today);
    await worker.scheduled(controller, { ...workerEnv, ...caps }, ctx);
    expect(sendBatchSpy).not.toHaveBeenCalled();
    sendBatchSpy.mockRestore();
  });
});
