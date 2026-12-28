// ABOUTME: Records research runs that have not stored a pack, one row per run, charged to a user and a UTC day.
// ABOUTME: Bounds what failed runs may spend in a day and tells the seeder which claims keep failing.
import type { SqlExecutor, SqlStatement } from "./client";

/** The claim a run was for. The raw fields match its stale_candidates row. */
export interface FailedClaim {
  claimKey: string;
  sourceRevisionId: number;
  pageId: number;
  sectionHeading: string;
  sentenceText: string;
  year: number;
}

/** Records one run of `claim`, charged to `userId` on `utcDay`, and returns its id. */
export async function recordResearchFailure(
  db: SqlExecutor,
  claim: FailedClaim,
  userId: string,
  utcDay: string,
): Promise<number> {
  const rows = await db
    .prepare(
      "INSERT INTO research_failures " +
        "(claim_key, source_revision_id, utc_day, user_id, page_id, section_heading, sentence_text, year) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
    )
    .bind(claim.claimKey, claim.sourceRevisionId, utcDay, userId, claim.pageId, claim.sectionHeading, claim.sentenceText, claim.year)
    .all<{ id: number }>();
  return rows[0].id;
}

/** Bound, UNEXECUTED removal of one run — for the batch that stores its pack. */
export function clearResearchFailureStatement(db: SqlExecutor, runId: number): SqlStatement {
  return db.prepare("DELETE FROM research_failures WHERE id = ?").bind(runId);
}

/** Bound, UNEXECUTED removal of a user's id from their runs — for account deletion. The runs stay in the day's total. */
export function detachUserFromFailuresStatement(db: SqlExecutor, userId: string): SqlStatement {
  return db.prepare("UPDATE research_failures SET user_id = NULL WHERE user_id = ?").bind(userId);
}

/** Runs without a pack across all users on one UTC day. */
export async function countResearchFailuresOnDay(db: SqlExecutor, utcDay: string): Promise<number> {
  const rows = await db
    .prepare("SELECT COUNT(*) AS n FROM research_failures WHERE utc_day = ?")
    .bind(utcDay)
    .all<{ n: number }>();
  return rows[0]?.n ?? 0;
}

/** Runs without a pack charged to one user on one UTC day. */
export async function countResearchFailuresForUserOnDay(db: SqlExecutor, userId: string, utcDay: string): Promise<number> {
  const rows = await db
    .prepare("SELECT COUNT(*) AS n FROM research_failures WHERE utc_day = ? AND user_id = ?")
    .bind(utcDay, userId)
    .all<{ n: number }>();
  return rows[0]?.n ?? 0;
}
