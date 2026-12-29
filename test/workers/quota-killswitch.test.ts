// ABOUTME: Workers-pool test — kill-switch blocks the consumer; quota ledger commits atomically with the pack on real D1.
// ABOUTME: Asserts the ledger row lands once per committed pack, and that an ON-kill-switch batch persists nothing and is held.
import { describe, it, expect, vi } from "vitest";
import worker from "../../workers/research/index";
import { testEnv } from "./test-env";
import { d1Executor } from "../../src/db/client";
import { upsertArticle } from "../../src/db/articles";
import { upsertVerdict } from "../../src/db/eligibility-verdicts";
import { GATE_VERSION } from "../../src/safelane/eligibility";
import { computeClaimKey, getPack } from "../../src/db/research-packs";
import { KILL_SWITCH_HOLD_SECONDS, type ResearchMessage } from "../../src/queue/research-jobs";

const PAGE_ID = 5252;
const REV_ID = 7007;
const SECTION = "Plans";
const SENTENCE = "The base will open by 2024.";
const YEAR = 2024;

const workerEnv = { DB: testEnv.DB, RESEARCH_QUEUE: testEnv.RESEARCH_QUEUE, AI: testEnv.AI };

function makeBatch(body: ResearchMessage) {
  const message = { id: "m1", timestamp: new Date(), body, attempts: 1, ack: vi.fn(), retry: vi.fn() };
  const batch = { queue: "research", messages: [message], ackAll: vi.fn(), retryAll: vi.fn() };
  return { batch, message };
}
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;

describe("consumer — quota ledger + kill-switch on real Miniflare D1", () => {
  it("a committed pack also writes exactly one quota_ledger row, atomically (admin user self-seeded)", async () => {
    const db = d1Executor(testEnv.DB);
    await upsertArticle(db, { pageId: PAGE_ID, title: "T", revisionId: REV_ID, fetchedAt: "2026-06-13T00:00:00.000Z" });
    await upsertVerdict(db, { pageId: PAGE_ID, revisionId: REV_ID, gateVersion: GATE_VERSION, eligibility: "easy_win", reasons: [], evaluatedAt: new Date().toISOString() });
    const claimKey = await computeClaimKey(PAGE_ID, SECTION, SENTENCE, YEAR);
    const body: ResearchMessage = { claimKey, pageId: PAGE_ID, sourceRevisionId: REV_ID, input: { claimText: SENTENCE, sectionHeading: SECTION, year: YEAR, sourceRevisionId: REV_ID } };
    const { batch, message } = makeBatch(body);

    await worker.queue(batch as unknown as MessageBatch<ResearchMessage>, workerEnv, ctx);

    expect(message.ack).toHaveBeenCalledTimes(1);
    expect(message.retry).not.toHaveBeenCalled();
    const read = await getPack(db, claimKey, REV_ID);
    expect(read.state).toBe("found");
    const ledger = await db.prepare("SELECT COUNT(*) AS n FROM quota_ledger WHERE claim_key = ?").bind(claimKey).all<{ n: number }>();
    expect(ledger[0].n).toBe(1);
    // The ledger row is keyed to the single-admin user (the actor for consumer/cron packs).
    const owner = await db.prepare("SELECT user_id FROM quota_ledger WHERE claim_key = ?").bind(claimKey).all<{ user_id: string }>();
    expect(owner[0].user_id).toBe("u_admin");
    // The stub provider surfaces no usage, so neurons/brave default to 0 — honest, not fabricated.
    const stats = await db.prepare("SELECT neurons, brave_query_count FROM quota_ledger WHERE claim_key = ?").bind(claimKey).all<{ neurons: number; brave_query_count: number }>();
    expect(stats[0]).toEqual({ neurons: 0, brave_query_count: 0 });
  });

  it("kill-switch ON: the consumer does NOT process — no pack, no ledger row, message held for later", async () => {
    const db = d1Executor(testEnv.DB);
    await upsertArticle(db, { pageId: PAGE_ID + 1, title: "T2", revisionId: REV_ID, fetchedAt: "2026-06-13T00:00:00.000Z" });
    const claimKey = await computeClaimKey(PAGE_ID + 1, SECTION, SENTENCE, YEAR);
    const body: ResearchMessage = { claimKey, pageId: PAGE_ID + 1, sourceRevisionId: REV_ID, input: { claimText: SENTENCE, sectionHeading: SECTION, year: YEAR, sourceRevisionId: REV_ID } };
    const { batch, message } = makeBatch(body);

    const sendSpy = vi.spyOn(testEnv.RESEARCH_QUEUE, "send");
    await worker.queue(batch as unknown as MessageBatch<ResearchMessage>, { ...workerEnv, RESEARCH_KILL_SWITCH: "1" }, ctx);

    // Paused, not dropped: the same message goes back on the queue with a delay, so it resumes when the
    // switch is turned off. retry() would spend max_retries and dead-letter it within seconds.
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).toHaveBeenCalledWith(body, { delaySeconds: KILL_SWITCH_HOLD_SECONDS });
    expect(message.ack).toHaveBeenCalledTimes(1);
    expect(message.retry).not.toHaveBeenCalled();
    sendSpy.mockRestore();
    const read = await getPack(db, claimKey, REV_ID);
    expect(read.state).toBe("not_found");
    const ledger = await db.prepare("SELECT COUNT(*) AS n FROM quota_ledger WHERE claim_key = ?").bind(claimKey).all<{ n: number }>();
    expect(ledger[0].n).toBe(0);
  });

  it("kill-switch ON and the hold cannot be enqueued: the original message is retried after the same delay, never acked", async () => {
    const body: ResearchMessage = { claimKey: "b".repeat(64), pageId: PAGE_ID, sourceRevisionId: REV_ID, input: { claimText: SENTENCE, sectionHeading: SECTION, year: YEAR, sourceRevisionId: REV_ID } };
    const { batch, message } = makeBatch(body);
    const sendSpy = vi.spyOn(testEnv.RESEARCH_QUEUE, "send").mockRejectedValue(new Error("Too Many Requests"));

    await worker.queue(batch as unknown as MessageBatch<ResearchMessage>, { ...workerEnv, RESEARCH_KILL_SWITCH: "1" }, ctx);

    expect(message.ack).not.toHaveBeenCalled();
    expect(message.retry).toHaveBeenCalledWith({ delaySeconds: KILL_SWITCH_HOLD_SECONDS });
    sendSpy.mockRestore();
  });
});
