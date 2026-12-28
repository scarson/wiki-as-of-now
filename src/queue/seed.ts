// ABOUTME: Seeder for the research queue — selects un-researched easy-win stale candidates at their live revision.
// ABOUTME: Uses packExists (full PK dedup) + in-memory claimKey dedup to collapse NFC/NFD byte-variant rows.
import type { SqlExecutor } from "../db/client";
import { computeClaimKey, packExists } from "../db/research-packs";
import { utcDayKey } from "../quota/reconcile";
import type { ResearchMessage } from "./research-jobs";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Over-select multiplier for the SQL LIMIT.
 *
 * Absorbs the shrinkage from SQL DISTINCT non-dedup and the in-memory claimKey/packed-skip
 * filters so the final set can still reach the requested `limit` after both filter passes.
 *
 * A fixed multiplier suffices because the SQL already leaves out byte-identical packed claims; only
 * NFC/NFD twins of packed claims reach the in-memory filters, so the window does not fill up as packs
 * accumulate.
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

/** Live-revision easy-win candidates without a pack. `extraJoin` and `where` narrow it further. */
function seedQuery(extraJoin: string, where: string, orderFirst: string): string {
  return (
    "SELECT DISTINCT c.page_id, c.section_heading, c.sentence_text, c.year, c.source_revision_id, c.surrounding_text, a.title AS article_title " +
    "FROM stale_candidates c " +
    "JOIN articles a ON a.page_id = c.page_id AND c.source_revision_id = a.revision_id " +
    "JOIN eligibility_verdicts v ON v.page_id = a.page_id AND v.revision_id = a.revision_id " +
      "AND v.gate_version = ? AND v.eligibility = 'easy_win' " +
    `LEFT JOIN research_packs p ON ${sameClaim("p")} ` +
    extraJoin +
    `WHERE p.claim_key IS NULL AND ${where} ` +
    `ORDER BY ${orderFirst}c.page_id, c.section_heading, c.year, c.sentence_text ` +
    "LIMIT ?"
  );
}

/** Join condition on the raw claim fields, for a table that stores them next to its claim_key. */
function sameClaim(alias: string): string {
  return (
    `${alias}.page_id = c.page_id AND ${alias}.source_revision_id = c.source_revision_id ` +
    `AND ${alias}.section_heading = c.section_heading AND ${alias}.sentence_text = c.sentence_text AND ${alias}.year = c.year`
  );
}

const UNTRIED_CLAIMS = seedQuery(`LEFT JOIN research_failures f ON ${sameClaim("f")} `, "f.claim_key IS NULL", "");

const FAILED_CLAIMS = seedQuery(
  "JOIN (SELECT page_id, source_revision_id, section_heading, sentence_text, year, SUM(utc_day >= ?) AS failed_runs " +
    "FROM research_failures GROUP BY claim_key, source_revision_id) f " +
    `ON ${sameClaim("f")} `,
  `f.failed_runs < ${MAX_FAILED_RUNS_PER_CLAIM}`,
  "f.failed_runs, ",
);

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
  const windowStart = utcDayKey(new Date(Date.parse(now) - (FAILURE_WINDOW_DAYS - 1) * 86_400_000).toISOString());
  const seen = new Set<string>();
  const messages: ResearchMessage[] = [];

  const queries: [sql: string, params: unknown[]][] = [
    [UNTRIED_CLAIMS, [gateVersion]],
    [FAILED_CLAIMS, [gateVersion, windowStart]],
  ];
  for (const [sql, params] of queries) {
    if (messages.length >= limit) break;
    const rows = await db.prepare(sql).bind(...params, limit * OVERSELECT_FACTOR).all<SeedRow>();

    for (const row of rows) {
      if (messages.length >= limit) break;

      const claimKey = await computeClaimKey(row.page_id, row.section_heading, row.sentence_text, row.year);

      // Layer 1: packExists dedup — matches the consumer's has() identity exactly.
      if (await packExists(db, claimKey, row.source_revision_id)) continue;

      // Layer 2: in-memory claimKey dedup — collapses NFC/NFD byte-variant rows SQL DISTINCT kept separate.
      if (seen.has(claimKey)) continue;
      seen.add(claimKey);

      messages.push({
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
      });
    }
  }

  return messages;
}
