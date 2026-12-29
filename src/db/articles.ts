// ABOUTME: Persistence for articles and their stale candidates — upsert, replace-on-detect (stable ids), read-back.
// ABOUTME: Engine-neutral via the async SqlExecutor port; the natural key (page_id) is never fabricated.
import type { SqlExecutor, SqlStatement } from "./client";
import { DETECTOR_VERSION } from "../detector/detect";
import type { StaleCandidate } from "../domain/types";

/** Article metadata persisted on lookup. `pageId` is the Wikipedia pageid (natural key). */
export interface ArticleRecord {
  pageId: number;
  title: string;
  revisionId: number;
  fetchedAt: string;
}

/** A stale candidate as stored and read back from D1, with its surrogate row id. */
export interface PersistedCandidate {
  id: number;
  pageId: number;
  sectionHeading: string;
  sentenceText: string;
  year: number;
  marker: string;
  score: number;
  explanation: string;
  detectorVersion: string;
  sourceRevisionId: number;
  /** The claim's contiguous section passage (detection-time capture); null for rows detected before it existed. */
  surroundingText: string | null;
}

/** Raw row shape from the stale_candidates table before mapping to camelCase. */
interface RawCandidateRow {
  id: number;
  page_id: number;
  section_heading: string;
  sentence_text: string;
  year: number;
  marker: string;
  score: number;
  explanation: string;
  detector_version: string;
  source_revision_id: number;
  surrounding_text: string | null;
}

/**
 * Inserts an article or, if its page_id already exists, updates the mutable
 * fields in place. Idempotent on the natural key: re-looking-up an article
 * refreshes its title/revision/fetched-at rather than erroring or duplicating.
 */
export async function upsertArticle(db: SqlExecutor, article: ArticleRecord): Promise<void> {
  await articleStatement(db, article).run();
}

/** A delayed capture must not move the article behind a revision already committed by another lookup. */
export function articleStatement(db: SqlExecutor, article: ArticleRecord): SqlStatement {
  return db
    .prepare(
      "INSERT INTO articles (page_id, title, revision_id, fetched_at) VALUES (?, ?, ?, ?) " +
        "ON CONFLICT(page_id) DO UPDATE SET title = excluded.title, " +
        "revision_id = excluded.revision_id, fetched_at = excluded.fetched_at " +
        "WHERE excluded.revision_id >= articles.revision_id"
    )
    .bind(article.pageId, article.title, article.revisionId, article.fetchedAt);
}

/** Marks a row awaiting a match while a replacement batch runs. Real revision ids are positive, and the mark never commits. */
const UNMATCHED_REVISION = -1;

/** The columns that say which claim a row is; every other column is detector output about that claim. */
interface ClaimIdentity {
  sectionHeading: string;
  sentenceText: string;
  year: number;
}
const identityKey = (c: ClaimIdentity): string => JSON.stringify([c.sectionHeading, c.sentenceText, c.year]);

/** The ids a page's stored claims hold, lowest first per claim (a claim can occur more than once). */
async function storedIdsByClaim(db: SqlExecutor, pageId: number, maxId: number): Promise<Map<string, number[]>> {
  const rows = await db
    .prepare(
      "SELECT id, section_heading AS sectionHeading, sentence_text AS sentenceText, year " +
        "FROM stale_candidates WHERE page_id = ? AND id <= ? ORDER BY id ASC"
    )
    .bind(pageId, maxId)
    .all<ClaimIdentity & { id: number }>();
  const ids = new Map<string, number[]>();
  for (const row of rows) {
    const key = identityKey(row);
    ids.set(key, [...(ids.get(key) ?? []), row.id]);
  }
  return ids;
}

/**
 * Replaces the persisted candidate set for a page with the supplied set, keeping the
 * stored set equal to the latest detector run: a re-run on a newer revision never
 * leaves stale rows from a prior run.
 *
 * A claim that is still present keeps its row id, because worksheet links and lane
 * selections address candidates by id. A claim is identified by (page, section,
 * sentence, year) — the same fields `computeClaimKey` hashes, so a kept id always
 * points at the same claim and research pack. Ids are AUTOINCREMENT, so the id of a
 * removed claim is never issued to another one.
 *
 * `sourceRevisionId` is the article revision the candidates were detected from;
 * `detector_version` is stamped from the detector's own version constant.
 *
 * The write is one atomic batch, so a failure changes nothing and overlapping captures
 * of a page serialize: every row of the page is marked unmatched, each supplied claim
 * takes over its row or is inserted, and rows still marked are deleted. The ids known
 * before the batch are bound directly; a claim without one also looks among rows added
 * since (id > maxId), so it adopts the row an overlapping capture has just inserted.
 */
export async function insertCandidates(
  db: SqlExecutor,
  pageId: number,
  sourceRevisionId: number,
  candidates: StaleCandidate[]
): Promise<void> {
  await db.batch(await candidateStatements(db, pageId, sourceRevisionId, candidates));
}

/** Prepared for the same batch as articleStatement. Only a winning capture may mark or insert claims. */
export async function candidateStatements(
  db: SqlExecutor,
  pageId: number,
  sourceRevisionId: number,
  candidates: StaleCandidate[]
): Promise<SqlStatement[]> {
  const [{ maxId }] = await db
    .prepare("SELECT COALESCE(MAX(id), 0) AS maxId FROM stale_candidates")
    .all<{ maxId: number }>();
  const storedIds = await storedIdsByClaim(db, pageId, maxId);

  const canReplace = "NOT EXISTS (SELECT 1 FROM articles WHERE page_id = ? AND revision_id > ?)";
  return [
    db.prepare("UPDATE stale_candidates SET source_revision_id = ? WHERE page_id = ? AND " + canReplace)
      .bind(UNMATCHED_REVISION, pageId, pageId, sourceRevisionId),
    ...candidates.map(c =>
      db
        .prepare(
          "INSERT INTO stale_candidates " +
            "(id, page_id, section_heading, sentence_text, year, marker, score, explanation, detector_version, source_revision_id, surrounding_text) " +
            "SELECT COALESCE(?, (SELECT id FROM stale_candidates WHERE id > ? AND page_id = ? AND section_heading = ? " +
            "AND sentence_text = ? AND year = ? AND source_revision_id = ? ORDER BY id LIMIT 1)), ?, ?, ?, ?, ?, ?, ?, ?, ?, ? " +
            "WHERE " + canReplace + " " +
            "ON CONFLICT(id) DO UPDATE SET marker = excluded.marker, score = excluded.score, explanation = excluded.explanation, " +
            "detector_version = excluded.detector_version, source_revision_id = excluded.source_revision_id, " +
            "surrounding_text = excluded.surrounding_text"
        )
        .bind(
          storedIds.get(identityKey(c))?.shift() ?? null,
          maxId,
          pageId,
          c.sectionHeading,
          c.sentenceText,
          c.year,
          UNMATCHED_REVISION,
          pageId,
          c.sectionHeading,
          c.sentenceText,
          c.year,
          c.marker,
          c.score.total,
          c.explanation,
          DETECTOR_VERSION,
          sourceRevisionId,
          c.surroundingText,
          pageId,
          sourceRevisionId
        )
    ),
    db
      .prepare("DELETE FROM stale_candidates WHERE page_id = ? AND source_revision_id = ?")
      .bind(pageId, UNMATCHED_REVISION),
  ];
}

/** Reads a page's persisted candidates, highest score first (stable on id). */
export async function getCandidatesByPageId(
  db: SqlExecutor,
  pageId: number
): Promise<PersistedCandidate[]> {
  const rows = await db
    .prepare(
      "SELECT id, page_id, section_heading, sentence_text, year, marker, score, explanation, detector_version, source_revision_id, surrounding_text " +
        "FROM stale_candidates WHERE page_id = ? ORDER BY score DESC, id ASC"
    )
    .bind(pageId)
    .all<RawCandidateRow>();

  return rows.map(persistedCandidate);
}

function persistedCandidate(row: RawCandidateRow): PersistedCandidate {
  return {
    id: row.id,
    pageId: row.page_id,
    sectionHeading: row.section_heading,
    sentenceText: row.sentence_text,
    year: row.year,
    marker: row.marker,
    score: row.score,
    explanation: row.explanation,
    detectorVersion: row.detector_version,
    sourceRevisionId: row.source_revision_id,
    surroundingText: row.surrounding_text,
  };
}

/** Reads the winning title, revision and candidates together, including a capture that found no claims. */
export async function getArticleCapture(db: SqlExecutor, pageId: number) {
  type CaptureRow = { title: string; revision_id: number } & (RawCandidateRow | { id: null });
  const rows = await db
    .prepare(
      "SELECT a.title, a.revision_id, c.* FROM articles a " +
        "LEFT JOIN stale_candidates c ON c.page_id = a.page_id AND c.source_revision_id = a.revision_id " +
        "WHERE a.page_id = ? ORDER BY c.score DESC, c.id ASC"
    )
    .bind(pageId)
    .all<CaptureRow>();
  if (!rows.length) throw new Error("Captured article is missing");
  return {
    title: rows[0].title,
    revisionId: rows[0].revision_id,
    candidates: rows.flatMap(row => row.id === null ? [] : [persistedCandidate(row)]),
  };
}

/** Reads a single article's persisted record by its natural key (page_id), or null if unknown. */
export async function getArticleByPageId(db: SqlExecutor, pageId: number): Promise<ArticleRecord | null> {
  const rows = await db
    .prepare("SELECT page_id, title, revision_id, fetched_at FROM articles WHERE page_id = ?")
    .bind(pageId)
    .all<{ page_id: number; title: string; revision_id: number; fetched_at: string }>();
  const r = rows[0];
  if (!r) return null;
  return { pageId: r.page_id, title: r.title, revisionId: r.revision_id, fetchedAt: r.fetched_at };
}
