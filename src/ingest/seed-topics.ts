// ABOUTME: The two v1 launch topics (category seed sets) + buildSeedList: members→counts→rank→persist.
// ABOUTME: Sequential pageview fetch (G14); deps injected so tests use fixtures, prod wires live clients.
import type { SqlExecutor } from "../db/client";
import { saveSeedList, getSeedListWithEntries, type SeedListRead } from "../db/seed-lists";
import { pageviewWindow, rankByPageviews } from "./pageviews";
import type { CategoryMember } from "./category-members";

export interface SeedTopic {
  slug: string;
  title: string;
  categories: string[];
}

// Seed categories chosen for populated mainspace membership (container categories like
// "Category:Military procurement" / "Category:Defense procurement" hold only subcategories,
// not articles, so they would yield empty lists). See phase-4 build report deviation D-1.
export const SEED_TOPICS: Record<string, SeedTopic> = {
  "military-procurement": {
    slug: "military-procurement",
    title: "Military procurement",
    categories: ["Category:Military acquisition", "Category:Arms industry"],
  },
  "infrastructure-megaprojects": {
    slug: "infrastructure-megaprojects",
    title: "Infrastructure megaprojects",
    categories: ["Category:Megaprojects", "Category:Proposed infrastructure"],
  },
};

/** The topic for a slug taken from a URL. Own keys only, so "constructor" is not a topic. */
function seedTopic(slug: string): SeedTopic | undefined {
  return Object.hasOwn(SEED_TOPICS, slug) ? SEED_TOPICS[slug] : undefined;
}

export interface BuildSeedListDeps {
  now: Date;
  fetchCategoryMembers: (category: string) => Promise<CategoryMember[]>;
  fetchPageviewCount: (title: string, window: { start: string; end: string }) => Promise<number>;
}

export async function buildSeedList(
  db: SqlExecutor,
  topicSlug: string,
  deps: BuildSeedListDeps
): Promise<{ entryCount: number }> {
  const topic = seedTopic(topicSlug);
  if (!topic) throw new Error(`unknown seed topic: ${topicSlug}`);
  const window = pageviewWindow(deps.now);

  // Gather unique members across the topic's categories (sequential — G14).
  const byPageId = new Map<number, CategoryMember>();
  for (const cat of topic.categories) {
    const members = await deps.fetchCategoryMembers(cat);
    for (const m of members) if (!byPageId.has(m.pageId)) byPageId.set(m.pageId, m);
  }

  // Sequential pageview fetch (G14 — never Promise.all over the live endpoint).
  const rankable = [];
  for (const m of byPageId.values()) {
    const count = await deps.fetchPageviewCount(m.title, window);
    rankable.push({ pageId: m.pageId, title: m.title, pageviewCount: count });
  }

  const ranked = rankByPageviews(rankable);
  await saveSeedList(
    db,
    {
      topic: topic.slug,
      title: topic.title,
      refreshedAt: deps.now.toISOString(),
      windowStart: window.start,
      windowEnd: window.end,
      entryCount: ranked.length,
    },
    ranked.map((r) => ({
      topic: topic.slug,
      rank: r.rank,
      pageId: r.pageId,
      articleTitle: r.title,
      pageviewCount: r.pageviewCount,
    }))
  );
  return { entryCount: ranked.length };
}

const REFRESH_AFTER_MS = 7 * 86_400_000;

/**
 * Serves the stored seed list for a known topic, recomputing it first if it is missing or its
 * `refreshed_at` is older than the 7-day cadence. Unknown topics return `not_found` without a fetch.
 * The recompute is a bounded, sequential operation (the topic's ≤2 categories × ≤100 members) — G14.
 *
 * A failed recompute stores nothing. The stored list is then served with its own `refreshed_at` (so its age
 * stays visible) and the next read tries again; with no stored list there is nothing to serve, so it throws.
 */
export async function getOrRefreshSeedList(
  db: SqlExecutor,
  topicSlug: string,
  deps: BuildSeedListDeps
): Promise<SeedListRead> {
  if (!seedTopic(topicSlug)) return { state: "not_found" };
  const existing = await getSeedListWithEntries(db, topicSlug);
  const isStale =
    existing.state !== "found" ||
    deps.now.getTime() - new Date(existing.list.refreshedAt).getTime() > REFRESH_AFTER_MS;
  if (!isStale) return existing;
  try {
    await buildSeedList(db, topicSlug, deps);
  } catch (err) {
    if (existing.state !== "found") throw err;
    console.warn("seed_list.refresh_failed", { topic: topicSlug, reason: err instanceof Error ? err.name : "unknown" });
    return existing;
  }
  return getSeedListWithEntries(db, topicSlug);
}
