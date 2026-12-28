// ABOUTME: Test helper — seeds a real article, stale candidate and research pack for worksheet tests.
// ABOUTME: Packs go through the production insert; callers override only the fields a case is about.
import type { SqlExecutor } from "../../src/db/client";
import { computeClaimKey, insertPackStatement, type ResearchPack } from "../../src/db/research-packs";

const SENTENCE = "It is expected to deliver in 2020.";

export const VERIFIED_CARD: ResearchPack["cards"][number] = {
  url: "https://example.gov/r",
  verbatimQuote: "It delivered its first unit in 2024.",
  advisorySupport: true,
  contextBefore: null,
  contextAfter: null,
};

export async function seedArticleAndCandidate(db: SqlExecutor): Promise<number> {
  await db.prepare("INSERT INTO articles (page_id, title, revision_id, fetched_at) VALUES (?,?,?,?)")
    .bind(42, "Example Program", 100, "2026-06-13T00:00:00.000Z").run();
  await db.prepare(
    "INSERT INTO stale_candidates (page_id, section_heading, sentence_text, year, marker, score, explanation, detector_version, source_revision_id) VALUES (?,?,?,?,?,?,?,?,?)",
  ).bind(42, "Development", SENTENCE, 2020, "expected to", 1.0, "Forward claim anchored to 2020.", "1.0.0", 100).run();
  const row = await db.prepare("SELECT id FROM stale_candidates WHERE page_id = 42").all<{ id: number }>();
  return row[0].id;
}

/** Stores a pack for the seeded candidate (no cards, dispositions or queries by default); returns its claim key. */
export async function seedPack(db: SqlExecutor, overrides: Partial<ResearchPack> = {}): Promise<string> {
  const claimKey = await computeClaimKey(42, "Development", SENTENCE, 2020);
  await insertPackStatement(db, {
    claimKey, sourceRevisionId: 100, pageId: 42, sectionHeading: "Development",
    sentenceText: SENTENCE, year: 2020,
    providerName: "fake", modelVersion: "fake-provider/0", status: "no_proposals",
    queries: [], cards: [], dispositions: [], evaluatedAt: "2026-06-13T00:00:00.000Z",
    ...overrides,
  }).run();
  return claimKey;
}

/** Stores a pack whose cards column holds JSON that is not a card list, so every read reports it unreadable. */
export async function seedUnreadablePack(db: SqlExecutor): Promise<void> {
  await seedPack(db);
  await db.prepare("UPDATE research_packs SET cards_json = '{}' WHERE page_id = 42").run();
}

/** Moves the article past the revision the pack was researched at. */
export async function advanceArticleRevision(db: SqlExecutor): Promise<void> {
  await db.prepare("UPDATE articles SET revision_id = 137 WHERE page_id = 42").run();
}
