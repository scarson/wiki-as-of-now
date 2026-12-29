// ABOUTME: Seeder for the research queue — selects un-researched easy-win stale candidates at their live revision.
// ABOUTME: Uses packExists (full PK dedup) + in-memory claimKey dedup to collapse NFC/NFD byte-variant rows.
import type { SqlExecutor } from "../db/client";
import { computeClaimKey, packExists } from "../db/research-packs";
import { utcDayKey } from "../quota/reconcile";
import { researchMessageBytes, type ResearchMessage } from "./research-jobs";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Over-select multiplier for the SQL LIMIT.
 *
 * Absorbs the shrinkage from SQL DISTINCT non-dedup and the in-memory claimKey/packed-skip
 * filters so the final set can still reach the requested `limit` after both filter passes.
 *
 * If failed claims or NFC/NFD twins fill a window, selection continues in page order.
 */
export const OVERSELECT_FACTOR = 3;

/**
 * Failed runs of one claim and revision, within FAILURE_WINDOW_DAYS, after which it is not seeded: two rounds of
 * the queue's four deliveries. A person can still request it, and a new article revision starts the count again.
 */
export const MAX_FAILED_RUNS_PER_CLAIM = 8;

/**
 * UTC days, today included, over which a claim's failed runs count against it. They expire because a run also
 * fails when the search or model provider is down, which says nothing about the claim.
 */
export const FAILURE_WINDOW_DAYS = 7;

// ---------------------------------------------------------------------------
// Raw row shape from the seeder query
// ---------------------------------------------------------------------------

interface SeedRow {
  page_id: number;
  section_heading: string;
  sentence_text: string;
  year: number;
  source_revision_id: number;
  surrounding_text: string | null;
  article_title: string;
}

/** Live-revision easy-win candidates without a byte-identical pack. */
const SEED_CLAIMS =
    "SELECT DISTINCT c.page_id, c.section_heading, c.sentence_text, c.year, c.source_revision_id, c.surrounding_text, a.title AS article_title " +
    "FROM stale_candidates c " +
    "JOIN articles a ON a.page_id = c.page_id AND c.source_revision_id = a.revision_id " +
    "JOIN eligibility_verdicts v ON v.page_id = a.page_id AND v.revision_id = a.revision_id " +
      "AND v.gate_version = ? AND v.eligibility = 'easy_win' " +
    "LEFT JOIN research_packs p ON p.page_id = c.page_id AND p.source_revision_id = c.source_revision_id " +
      "AND p.section_heading = c.section_heading AND p.sentence_text = c.sentence_text AND p.year = c.year " +
    "WHERE p.claim_key IS NULL " +
    "ORDER BY c.page_id, c.section_heading, c.year, c.sentence_text, c.surrounding_text " +
    "LIMIT ? OFFSET ?";

/** The daily budget bounds this window. Only the canonical key and revision identify a claim across spellings. */
async function recentFailureCounts(db: SqlExecutor, windowStart: string): Promise<Map<string, number>> {
  const rows = await db.prepare(
    "SELECT claim_key, source_revision_id, COUNT(*) AS failed_runs FROM research_failures " +
      "WHERE utc_day >= ? GROUP BY claim_key, source_revision_id",
  ).bind(windowStart).all<{ claim_key: string; source_revision_id: number; failed_runs: number }>();
  return new Map(rows.map((row) => [`${row.claim_key}:${row.source_revision_id}`, row.failed_runs]));
}

// ---------------------------------------------------------------------------
// selectResearchSeeds
// ---------------------------------------------------------------------------

/**
 * Returns pre-built ResearchMessages for un-researched easy-win stale candidates
 * at their live revision.
 *
 * Dedup strategy (a SQL pre-filter, then two authoritative layers):
 *  0. An anti-join on the raw claim fields leaves out claims packed at this revision. Equal raw fields
 *     imply an equal claimKey, so it never hides an unpacked claim; it can miss an NFC/NFD twin.
 *  1. packExists(claimKey, source_revision_id) — exact match of the consumer's
 *     has() identity, which the anti-join alone would disagree with after the NFC fold.
 *  2. In-memory claimKey Set — collapses NFC/NFD byte-variant candidate rows
 *     that SQL DISTINCT keeps separate (both fold to the same claimKey).
 *
 * The SQL query joins to articles (live revision) and eligibility_verdicts (easy_win
 * at that revision + gateVersion), then applies a deterministic ORDER BY so two
 * calls on the same DB always return the same sequence.
 *
 * Claims whose research has failed come last, fewest recent failures first, and drop out after
 * MAX_FAILED_RUNS_PER_CLAIM until those failures are FAILURE_WINDOW_DAYS old. A failed claim has no pack, so in page order alone a few claims with
 * unreachable sources would fill every seeding round and nothing behind them would be researched.
 */
export async function selectResearchSeeds(
  db: SqlExecutor,
  opts: { gateVersion: string; limit: number; now: string },
): Promise<ResearchMessage[]> {
  const { gateVersion, limit, now } = opts;
  if (limit <= 0) return [];
  const windowStart = utcDayKey(new Date(Date.parse(now) - (FAILURE_WINDOW_DAYS - 1) * 86_400_000).toISOString());
  const seen = new Set<string>();
  const byFailures = Array.from({ length: MAX_FAILED_RUNS_PER_CLAIM }, (): ResearchMessage[] => []);
  const pageSize = limit * OVERSELECT_FACTOR;
  const page = (offset: number) => db.prepare(SEED_CLAIMS).bind(gateVersion, pageSize, offset).all<SeedRow>();
  let rows = await page(0);
  if (rows.length === 0) return [];
  const failures = await recentFailureCounts(db, windowStart);

  for (let offset = pageSize; ; offset += pageSize) {
    for (const row of rows) {
      const claimKey = await computeClaimKey(row.page_id, row.section_heading, row.sentence_text, row.year);
      const count = failures.get(`${claimKey}:${row.source_revision_id}`) ?? 0;
      if (count >= MAX_FAILED_RUNS_PER_CLAIM || byFailures[count].length >= limit) continue;

      // Layer 1: packExists dedup — matches the consumer's has() identity exactly.
      if (await packExists(db, claimKey, row.source_revision_id)) continue;

      // Layer 2: in-memory claimKey dedup — collapses NFC/NFD byte-variant rows SQL DISTINCT kept separate.
      if (seen.has(claimKey)) continue;
      seen.add(claimKey);

      const message: ResearchMessage = {
        claimKey,
        pageId: row.page_id,
        sourceRevisionId: row.source_revision_id,
        input: {
          claimText: row.sentence_text,
          sectionHeading: row.section_heading,
          year: row.year,
          sourceRevisionId: row.source_revision_id,
          articleTitle: row.article_title,
          // Absent (never a JSON null) when the row predates surrounding-text capture.
          ...(row.surrounding_text !== null ? { surroundingText: row.surrounding_text } : {}),
        },
      };
      if (researchMessageBytes(message) === null) continue;
      byFailures[count].push(message);
      if (byFailures[0].length >= limit) return byFailures[0];
    }
    if (rows.length < pageSize) break;
    rows = await page(offset);
  }

  return byFailures.flat().slice(0, limit);
}
