// ABOUTME: Tests migration 0013 — removes research packs that hold no evidence, with their ledger rows, and audits the count.
// ABOUTME: Applies the real migration files in order, seeding rows in between as a deployed database would have them.
import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import { readFileSync, readdirSync } from "node:fs";
import { betterSqliteExecutor } from "../../src/db/local-db";
import { makeAuditLog } from "../../src/db/audit-log";
import { insertPackStatement, packExists, type ResearchPack } from "../../src/db/research-packs";
import { insertQuotaEntryStatement } from "../../src/db/quota-ledger";
import { upsertUser } from "../../src/db/users";
import { remainingDailyQuota } from "../../src/quota/reconcile";

const PURGE = "0013_purge_empty_research_packs.sql";
const DAY = "2026-07-19T00:00:00.000Z";

function databaseBeforePurge() {
  const raw = new Database(":memory:");
  raw.pragma("foreign_keys = ON");
  for (const f of readdirSync("migrations").filter((f) => f.endsWith(".sql") && f < PURGE).sort()) {
    raw.exec(readFileSync(`migrations/${f}`, "utf8"));
  }
  raw.prepare("INSERT INTO articles VALUES (1, 'A', 100, ?)").run(DAY);
  return { db: betterSqliteExecutor(raw), purge: () => raw.exec(readFileSync(`migrations/${PURGE}`, "utf8")), raw };
}

const CARD = { url: "https://a.gov/x", verbatimQuote: "It opened in 2021.", advisorySupport: true, contextBefore: null, contextAfter: null };

function pack(claimKey: string, overrides: Partial<ResearchPack>): ResearchPack {
  return {
    claimKey, sourceRevisionId: 100, pageId: 1, sectionHeading: "S", sentenceText: claimKey, year: 2020,
    providerName: "workers-ai", modelVersion: "m", status: "no_proposals",
    queries: [], cards: [], dispositions: [], evaluatedAt: DAY, ...overrides,
  };
}

describe("0013_purge_empty_research_packs migration", () => {
  it("removes packs without evidence and their ledger rows, and keeps packs with evidence", async () => {
    const { db, purge, raw } = databaseBeforePurge();
    await upsertUser(db, { userId: "u_alice", identityProvider: "google", identitySubject: "a", email: "a@e.com", createdAt: DAY });
    const packs = [
      pack("nothing-proposed", {}),
      pack("all-dropped", { status: "proposals_present", dispositions: [{ url: "https://a.gov/x", reason: "timeout" }] }),
      pack("has-evidence", { status: "proposals_present", cards: [CARD] }),
    ];
    for (const p of packs) {
      await insertPackStatement(db, p).run();
      await insertQuotaEntryStatement(db, { claimKey: p.claimKey, sourceRevisionId: 100, userId: "u_alice", evaluatedAt: DAY, neurons: 0, braveQueryCount: 1 }).run();
    }
    await makeAuditLog(db).append({ actor: "system", eventType: "research.completed", payload: { claimKey: "nothing-proposed" } });

    purge();

    expect(await packExists(db, "nothing-proposed", 100)).toBe(false);
    expect(await packExists(db, "all-dropped", 100)).toBe(false);
    expect(await packExists(db, "has-evidence", 100)).toBe(true);
    // A ledger row left behind would keep the claim's next pack from being counted against the daily caps.
    expect(raw.prepare("SELECT claim_key FROM quota_ledger").all()).toEqual([{ claim_key: "has-evidence" }]);
    const audit = await makeAuditLog(db).read();
    expect(audit.map((r) => [r.actor, r.eventType, r.payload])).toEqual([
      ["system", "research.completed", { claimKey: "nothing-proposed" }],
      ["system", "research.empty_packs_purged", { count: 2 }],
    ]);
    expect(audit[1].ts).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  });

  it("charges today's purged runs to the failure budgets, retaining detached runs only in the global total", async () => {
    const { db, purge, raw } = databaseBeforePurge();
    const now = new Date().toISOString();
    const day = now.slice(0, 10);
    await upsertUser(db, { userId: "u_alice", identityProvider: "google", identitySubject: "a", email: "a@e.com", createdAt: DAY });
    for (const p of [
      pack("empty", { evaluatedAt: now }),
      pack("detached", { evaluatedAt: now }),
      pack("prior", { evaluatedAt: "2020-01-01T12:00:00.000Z" }),
      pack("kept", { evaluatedAt: now, status: "proposals_present", cards: [CARD] }),
    ]) {
      await insertPackStatement(db, p).run();
      await insertQuotaEntryStatement(db, {
        claimKey: p.claimKey, sourceRevisionId: 100, userId: "u_alice", evaluatedAt: p.evaluatedAt, neurons: 0, braveQueryCount: 1,
      }).run();
    }
    raw.prepare("UPDATE quota_ledger SET user_id = NULL WHERE claim_key IN ('detached', 'kept')").run();
    await insertPackStatement(db, pack("unmetered", { evaluatedAt: now })).run();

    purge();

    expect(raw.prepare("SELECT claim_key, user_id, utc_day FROM research_failures ORDER BY claim_key").all()).toEqual([
      { claim_key: "detached", user_id: null, utc_day: day },
      { claim_key: "empty", user_id: "u_alice", utc_day: day },
    ]);
    const caps = { perUserDailyCap: 1, globalDailyCap: 3 };
    expect(await remainingDailyQuota(db, "u_alice", now, caps)).toBe(0);
    expect(await remainingDailyQuota(db, "u_bob", now, caps)).toBe(1);
    expect(await remainingDailyQuota(db, "u_bob", now, { ...caps, globalDailyCap: 2 })).toBe(0);
  });

  it("records nothing when there was nothing to remove", async () => {
    const { db, purge } = databaseBeforePurge();
    await insertPackStatement(db, pack("has-evidence", { status: "proposals_present", cards: [CARD] })).run();
    purge();
    expect(await makeAuditLog(db).read()).toEqual([]);
  });
});
