// ABOUTME: Quota reconciliation — the metered unit is research-pack inserts, counted on a UTC-day window.
// ABOUTME: assertQuotaAvailable is the advisory pre-enqueue fast-fail; the sequential consumer's count-at-commit is the authoritative cap.
import type { SqlExecutor, SqlStatement } from "../db/client";
import type { ResearchPack } from "../db/research-packs";
import { insertQuotaEntryStatement, countPacksForUserOnDay, countPacksGlobalOnDay } from "../db/quota-ledger";
import { countResearchFailuresOnDay } from "../db/research-failures";
import type { QuotaConfig } from "./config";

export class QuotaExceededError extends Error {
  constructor(public readonly scope: "user" | "global" | "failures") {
    super(`quota exceeded: ${scope} daily cap reached`);
    this.name = "QuotaExceededError";
  }
}

/** UTC calendar-day key (YYYY-MM-DD) for the daily-cap window. Always UTC (CC-13). */
export function utcDayKey(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

/** Builds the bound, unexecuted ledger-insert statement to commit atomically WITH the pack insert.
 *  Same executor instance as the pack statement (CC-3). Records neurons/brave count as observability stats only. */
export function quotaEntryFor(
  db: SqlExecutor,
  args: { userId: string; pack: ResearchPack; neurons: number; braveQueryCount: number },
): SqlStatement {
  return insertQuotaEntryStatement(db, {
    claimKey: args.pack.claimKey,
    sourceRevisionId: args.pack.sourceRevisionId,
    userId: args.userId,
    evaluatedAt: args.pack.evaluatedAt,
    neurons: args.neurons,
    braveQueryCount: args.braveQueryCount,
  });
}

/**
 * True once `utcDay`'s failed research runs have used up their budget. A run that stores no pack writes no ledger
 * row, so the pack caps cannot see what it spent; without this limit an unreachable source is retried for ever.
 * The budget equals the global pack cap, so a day never pays for more than twice that many runs.
 */
export async function failureBudgetSpent(db: SqlExecutor, utcDay: string, config: QuotaConfig): Promise<boolean> {
  return (await countResearchFailuresOnDay(db, utcDay)) >= config.globalDailyCap;
}

/**
 * How many more packs `userId` may commit on `nowIso`'s UTC day: the smaller of the user and global headroom, and
 * none once the day's failure budget is spent.
 */
export async function remainingDailyQuota(
  db: SqlExecutor,
  userId: string,
  nowIso: string,
  config: QuotaConfig,
): Promise<number> {
  const day = utcDayKey(nowIso);
  if (await failureBudgetSpent(db, day, config)) return 0;
  const userRemaining = config.perUserDailyCap - (await countPacksForUserOnDay(db, userId, day));
  const globalRemaining = config.globalDailyCap - (await countPacksGlobalOnDay(db, day));
  return Math.max(0, Math.min(userRemaining, globalRemaining));
}

/**
 * Advisory pre-enqueue fast-fail. Throws QuotaExceededError if the user or global UTC-day cap, or
 * the day's failure budget, is already reached. NOT a hard guarantee against concurrent enqueues (count-then-act — testing-pitfalls §5):
 * the ledger rows it counts exist only AFTER commit, so a burst of distinct candidates can all pass this
 * low-count pre-check. The authoritative cap is the SEQUENTIAL consumer's count-at-commit (CC-16) in
 * handleResearchMessage — the only race-free point. This check just fails fast and keeps the queue from
 * filling with work that will be dropped at commit time.
 */
export async function assertQuotaAvailable(
  db: SqlExecutor,
  userId: string,
  nowIso: string,
  config: QuotaConfig,
): Promise<void> {
  const day = utcDayKey(nowIso);
  const userCount = await countPacksForUserOnDay(db, userId, day);
  if (userCount >= config.perUserDailyCap) throw new QuotaExceededError("user");
  const globalCount = await countPacksGlobalOnDay(db, day);
  if (globalCount >= config.globalDailyCap) throw new QuotaExceededError("global");
  if (await failureBudgetSpent(db, day, config)) throw new QuotaExceededError("failures");
}
