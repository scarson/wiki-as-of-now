// ABOUTME: Typed data layer for topic seed lists — upsert a list + replace its ranked entries, read them back.
// ABOUTME: Header and entries are written in one atomic batch: any visitor's read can trigger a refresh, so writers may overlap.
import type { SqlExecutor, SqlStatement } from "./client";

export interface SeedList {
  topic: string;
  title: string;
  refreshedAt: string;
  windowStart: string;
  windowEnd: string;
  entryCount: number;
}
export interface SeedListEntry {
  topic: string;
  rank: number;
  pageId: number;
  articleTitle: string;
  pageviewCount: number;
}
export type SeedListRead =
  | { state: "found"; list: SeedList; entries: SeedListEntry[] }
  | { state: "not_found" };

interface RawListRow {
  topic: string;
  title: string;
  refreshed_at: string;
  window_start: string;
  window_end: string;
  entry_count: number;
}
interface RawEntryRow {
  topic: string;
  rank: number;
  page_id: number;
  article_title: string;
  pageview_count: number;
}

function headerStatement(db: SqlExecutor, list: SeedList): SqlStatement {
  return db
    .prepare(
      "INSERT INTO seed_lists (topic, title, refreshed_at, window_start, window_end, entry_count) " +
        "VALUES (?, ?, ?, ?, ?, ?) " +
        "ON CONFLICT(topic) DO UPDATE SET title=excluded.title, refreshed_at=excluded.refreshed_at, " +
        "window_start=excluded.window_start, window_end=excluded.window_end, entry_count=excluded.entry_count"
    )
    .bind(list.topic, list.title, list.refreshedAt, list.windowStart, list.windowEnd, list.entryCount);
}

function replaceEntriesStatements(db: SqlExecutor, topic: string, entries: SeedListEntry[]): SqlStatement[] {
  return [
    db.prepare("DELETE FROM seed_list_entries WHERE topic = ?").bind(topic),
    ...entries.map((e) =>
      db
        .prepare(
          "INSERT INTO seed_list_entries (topic, rank, page_id, article_title, pageview_count) VALUES (?, ?, ?, ?, ?)"
        )
        .bind(e.topic, e.rank, e.pageId, e.articleTitle, e.pageviewCount)
    ),
  ];
}

/** Inserts a seed-list header or, if the topic exists, updates its mutable fields in place. */
export async function upsertSeedList(db: SqlExecutor, list: SeedList): Promise<void> {
  await headerStatement(db, list).run();
}

/** Replace ALL entries for a topic, atomically. The parent seed_lists row must already exist. */
export async function replaceSeedListEntries(
  db: SqlExecutor,
  topic: string,
  entries: SeedListEntry[]
): Promise<void> {
  await db.batch(replaceEntriesStatements(db, topic, entries));
}

/**
 * Stores a complete seed list: header and all entries in one atomic batch. `refreshed_at` marks a list as
 * fresh for days, so it must never become visible without the full entry set it describes.
 */
export async function saveSeedList(db: SqlExecutor, list: SeedList, entries: SeedListEntry[]): Promise<void> {
  await db.batch([headerStatement(db, list), ...replaceEntriesStatements(db, list.topic, entries)]);
}

/** Reads a seed list and its ranked entries; returns not_found (never throws) for an unknown topic. */
export async function getSeedListWithEntries(db: SqlExecutor, topic: string): Promise<SeedListRead> {
  const listRows = await db
    .prepare(
      "SELECT l.topic, l.title, l.refreshed_at, l.window_start, l.window_end, l.entry_count, " +
        "e.rank, e.page_id, e.article_title, e.pageview_count FROM seed_lists l " +
        "LEFT JOIN seed_list_entries e ON e.topic = l.topic WHERE l.topic = ? ORDER BY e.rank ASC"
    )
    .bind(topic)
    .all<RawListRow & (RawEntryRow | { rank: null })>();
  if (listRows.length === 0) return { state: "not_found" };
  const r = listRows[0];
  const list: SeedList = {
    topic: r.topic,
    title: r.title,
    refreshedAt: r.refreshed_at,
    windowStart: r.window_start,
    windowEnd: r.window_end,
    entryCount: r.entry_count,
  };
  const entries: SeedListEntry[] = listRows.flatMap((e) => e.rank === null ? [] : [{
    topic: e.topic,
    rank: e.rank,
    pageId: e.page_id,
    articleTitle: e.article_title,
    pageviewCount: e.pageview_count,
  }]);
  return { state: "found", list, entries };
}
