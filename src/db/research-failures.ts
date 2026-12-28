// ABOUTME: Counts research runs that ended without a pack, per claim, revision and UTC day.
// ABOUTME: Bounds what failed runs may spend in a day and tells the seeder which claims keep failing.
import type { SqlExecutor } from "./client";

/** The claim a failed run was for. The raw fields match its stale_candidates row. */
export interface FailedClaim {
  claimKey: string;
  sourceRevisionId: number;
  pageId: number;
  sectionHeading: string;
  sentenceText: string;
  year: number;
}

/** Adds one failed run of `claim` on `utcDay`. */
export async function recordResearchFailure(db: SqlExecutor, claim: FailedClaim, utcDay: string): Promise<void> {
  await db
    .prepare(
      "INSERT INTO research_failures " +
        "(claim_key, source_revision_id, utc_day, page_id, section_heading, sentence_text, year, attempts) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, 1) " +
        "ON CONFLICT(claim_key, source_revision_id, utc_day) DO UPDATE SET attempts = attempts + 1",
    )
    .bind(claim.claimKey, claim.sourceRevisionId, utcDay, claim.pageId, claim.sectionHeading, claim.sentenceText, claim.year)
    .run();
}

/** Failed runs across all claims on one UTC day. */
export async function countResearchFailuresOnDay(db: SqlExecutor, utcDay: string): Promise<number> {
  const rows = await db
    .prepare("SELECT COALESCE(SUM(attempts), 0) AS n FROM research_failures WHERE utc_day = ?")
    .bind(utcDay)
    .all<{ n: number }>();
  return rows[0]?.n ?? 0;
}
