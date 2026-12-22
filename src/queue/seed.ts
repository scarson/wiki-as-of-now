// ABOUTME: Seeder for the research queue — selects un-researched easy-win stale candidates at their live revision.
// ABOUTME: Uses packExists (full PK dedup) + in-memory claimKey dedup to collapse NFC/NFD byte-variant rows.
import type { SqlExecutor } from "../db/client";
import { computeClaimKey, packExists } from "../db/research-packs";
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
 */
export async function selectResearchSeeds(
  db: SqlExecutor,
  opts: { gateVersion: string; limit: number },
): Promise<ResearchMessage[]> {
  const { gateVersion, limit } = opts;

  const rows = await db
    .prepare(
      "SELECT DISTINCT c.page_id, c.section_heading, c.sentence_text, c.year, c.source_revision_id, c.surrounding_text, a.title AS article_title " +
      "FROM stale_candidates c " +
      "JOIN articles a ON a.page_id = c.page_id AND c.source_revision_id = a.revision_id " +
      "JOIN eligibility_verdicts v ON v.page_id = a.page_id AND v.revision_id = a.revision_id " +
        "AND v.gate_version = ? AND v.eligibility = 'easy_win' " +
      "LEFT JOIN research_packs p ON p.page_id = c.page_id AND p.source_revision_id = c.source_revision_id " +
        "AND p.section_heading = c.section_heading AND p.sentence_text = c.sentence_text AND p.year = c.year " +
      "WHERE p.claim_key IS NULL " +
      "ORDER BY c.page_id, c.section_heading, c.year, c.sentence_text " +
      "LIMIT ?"
    )
    .bind(gateVersion, limit * OVERSELECT_FACTOR)
    .all<SeedRow>();

  const seen = new Set<string>();
  const messages: ResearchMessage[] = [];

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

  return messages;
}
