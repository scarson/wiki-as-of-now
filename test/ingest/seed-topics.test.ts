// ABOUTME: Tests for the two launch topics + buildSeedList — fixtures for network, real D1 for persistence.
// ABOUTME: Verifies dedup-by-pageId, ranking order, window snapshot, and persisted round-trip.
import { describe, it, expect, vi } from "vitest";
import { allowConsole } from "../setup/pristine";
import { fetchPageviewCount } from "../../src/ingest/pageviews";
import { WikimediaUnavailableError } from "../../src/ingest/wikimedia";
import { freshTestDb, freshTestExecutor } from "../helpers/db";
import { betterSqliteExecutor } from "../../src/db/local-db";
import { SEED_TOPICS, buildSeedList, getOrRefreshSeedList } from "../../src/ingest/seed-topics";
import { getSeedListWithEntries } from "../../src/db/seed-lists";

describe("seed-topics", () => {
  it("defines exactly the two launch topics", () => {
    expect(Object.keys(SEED_TOPICS).sort()).toEqual([
      "infrastructure-megaprojects",
      "military-procurement",
    ]);
  });

  it("each topic carries a slug, title, and at least one seed category", () => {
    for (const [slug, t] of Object.entries(SEED_TOPICS)) {
      expect(t.slug).toBe(slug);
      expect(typeof t.title).toBe("string");
      expect(t.categories.length).toBeGreaterThan(0);
    }
  });

  it("buildSeedList composes members → counts → rank → persists, with a fixed clock", async () => {
    const db = freshTestExecutor();
    const deps = {
      now: new Date("2026-06-13T12:00:00Z"),
      fetchCategoryMembers: async () => [
        { pageId: 1, title: "Alpha" },
        { pageId: 2, title: "Beta" },
        { pageId: 1, title: "Alpha" }, // dup pageId
      ],
      fetchPageviewCount: async (t: string) => (t === "Alpha" ? 9000 : 4000),
    };
    const result = await buildSeedList(db, "military-procurement", deps);
    expect(result.entryCount).toBe(2); // dedup by pageId
    const read = await getSeedListWithEntries(db, "military-procurement");
    expect(read.state).toBe("found");
    if (read.state === "found") {
      expect(read.entries.map((e) => e.rank)).toEqual([1, 2]);
      expect(read.entries[0].articleTitle).toBe("Alpha");
      expect(read.entries[0].pageviewCount).toBe(9000);
      expect(read.list.windowEnd).toBe("2026-06-11");
      expect(read.list.entryCount).toBe(2);
    }
  });

  it("buildSeedList on an unknown topic throws (caller bug, not a runtime input)", async () => {
    const db = freshTestExecutor();
    await expect(
      buildSeedList(db, "bogus", {
        now: new Date(),
        fetchCategoryMembers: async () => [],
        fetchPageviewCount: async () => 0,
      })
    ).rejects.toThrow(/unknown seed topic/);
  });

  it("buildSeedList with an empty category set persists an empty list, not a crash", async () => {
    const db = freshTestExecutor();
    const result = await buildSeedList(db, "military-procurement", {
      now: new Date("2026-06-13T12:00:00Z"),
      fetchCategoryMembers: async () => [],
      fetchPageviewCount: async () => 0,
    });
    expect(result.entryCount).toBe(0);
    const read = await getSeedListWithEntries(db, "military-procurement");
    expect(read.state).toBe("found");
    if (read.state === "found") expect(read.entries).toEqual([]);
  });

  it("buildSeedList leaves the stored list untouched when an entry insert fails partway", async () => {
    const raw = freshTestDb();
    const db = betterSqliteExecutor(raw);
    const members = (names: string[]) => names.map((title, i) => ({ pageId: i + 1, title }));
    await buildSeedList(db, "military-procurement", {
      now: new Date("2026-06-01T12:00:00Z"),
      fetchCategoryMembers: async () => members(["Alpha", "Beta"]),
      fetchPageviewCount: async () => 10,
    });
    const before = await getSeedListWithEntries(db, "military-procurement");

    raw.exec(
      "CREATE TRIGGER fail_third_entry BEFORE INSERT ON seed_list_entries WHEN NEW.rank = 3 " +
        "BEGIN SELECT RAISE(ABORT, 'injected insert failure'); END"
    );
    await expect(
      buildSeedList(db, "military-procurement", {
        now: new Date("2026-06-13T12:00:00Z"),
        fetchCategoryMembers: async () => members(["Gamma", "Delta", "Epsilon", "Zeta"]),
        fetchPageviewCount: async () => 20,
      })
    ).rejects.toThrow("injected insert failure");

    expect(await getSeedListWithEntries(db, "military-procurement")).toEqual(before);
  });

  it("two simultaneous first requests both succeed and leave one complete list", async () => {
    const db = freshTestExecutor();
    const deps = {
      now: new Date("2026-06-13T12:00:00Z"),
      fetchCategoryMembers: async () => ["Alpha", "Beta", "Gamma"].map((title, i) => ({ pageId: i + 1, title })),
      fetchPageviewCount: async () => 10,
    };
    const reads = await Promise.all([
      getOrRefreshSeedList(db, "military-procurement", deps),
      getOrRefreshSeedList(db, "military-procurement", deps),
    ]);
    for (const read of reads) {
      expect(read.state).toBe("found");
      if (read.state === "found") {
        expect(read.list.entryCount).toBe(3);
        expect(read.entries.map((e) => e.articleTitle)).toEqual(["Alpha", "Beta", "Gamma"]);
      }
    }
  });
});

describe("getOrRefreshSeedList — unknown topics", () => {
  it("reports not_found without a fetch, including for names every object inherits", async () => {
    const fetchCategoryMembers = async (): Promise<never> => { throw new Error("must not fetch"); };
    for (const topic of ["bogus", "constructor", "toString", "__proto__"]) {
      const read = await getOrRefreshSeedList(freshTestExecutor(), topic, {
        now: new Date(), fetchCategoryMembers, fetchPageviewCount: async () => 0,
      });
      expect(read).toEqual({ state: "not_found" });
    }
  });
});

describe("getOrRefreshSeedList — failed refresh", () => {
  const TOPIC = "military-procurement";
  const members = async () => ["Alpha", "Beta"].map((title, i) => ({ pageId: i + 1, title }));
  /** The real pageviews client, throttled by the upstream from the second article on. */
  function throttledCounts() {
    let calls = 0;
    return (title: string, window: { start: string; end: string }) =>
      fetchPageviewCount(title, window, {
        fetchFn: async () =>
          ++calls === 1
            ? { ok: true, status: 200, json: async () => ({ items: [{ views: 5 }] }) }
            : { ok: false, status: 429, json: async () => ({ title: "Too many requests" }) },
      });
  }

  it("serves the stored list unchanged, keeps its original date, and retries on the next read", async () => {
    allowConsole();
    const db = freshTestExecutor();
    await buildSeedList(db, TOPIC, {
      now: new Date("2026-06-01T12:00:00Z"),
      fetchCategoryMembers: members,
      fetchPageviewCount: async (t) => (t === "Alpha" ? 1 : 9000),
    });
    const stored = await getSeedListWithEntries(db, TOPIC);

    const read = await getOrRefreshSeedList(db, TOPIC, {
      now: new Date("2026-06-13T12:00:00Z"),
      fetchCategoryMembers: members,
      fetchPageviewCount: throttledCounts(),
    });
    expect(read).toEqual(stored);
    // Topic slug + error class only — never article titles.
    expect(vi.mocked(console.warn).mock.calls).toEqual([
      ["seed_list.refresh_failed", { topic: TOPIC, reason: "WikimediaUnavailableError" }],
    ]);

    const recovered = await getOrRefreshSeedList(db, TOPIC, {
      now: new Date("2026-06-13T12:05:00Z"),
      fetchCategoryMembers: members,
      fetchPageviewCount: async () => 7,
    });
    if (recovered.state !== "found") throw new Error("expected a list");
    expect(recovered.list.refreshedAt).toBe("2026-06-13T12:05:00.000Z");
  });

  it("raises when no list has ever been stored, and stores nothing", async () => {
    const db = freshTestExecutor();
    await expect(
      getOrRefreshSeedList(db, TOPIC, {
        now: new Date("2026-06-13T12:00:00Z"),
        fetchCategoryMembers: members,
        fetchPageviewCount: throttledCounts(),
      })
    ).rejects.toBeInstanceOf(WikimediaUnavailableError);
    expect(await getSeedListWithEntries(db, TOPIC)).toEqual({ state: "not_found" });
  });
});
