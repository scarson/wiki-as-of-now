// ABOUTME: Renders the worksheet page to static HTML over real rows, once per honesty state.
// ABOUTME: Asserts the research-record link appears exactly once when a readable pack exists, and never otherwise.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { SqlExecutor, SqlStatement } from "../../src/db/client";
import type { WorksheetHonestyKind } from "../../src/worksheet/view-types";
import { honestyBannerText } from "../../src/worksheet/honesty-banner";
import { freshTestExecutor } from "../helpers/db";
import {
  VERIFIED_CARD,
  advanceArticleRevision,
  seedArticleAndCandidate,
  seedPack,
  seedUnreadablePack,
} from "../helpers/worksheet-fixture";
import { allowConsole } from "../setup/pristine";

let db: SqlExecutor;

/** The local executor behind D1's binding shape: rows arrive in a `{ results }` envelope. */
function d1Binding(executor: SqlExecutor) {
  const wrap = (stmt: SqlStatement): object => ({
    bind: (...params: unknown[]) => wrap(stmt.bind(...params)),
    run: () => stmt.run(),
    all: async () => ({ results: await stmt.all() }),
  });
  return { prepare: (sql: string) => wrap(executor.prepare(sql)) };
}

// The page reads its bindings via getCloudflareContext(), which only exists inside a Worker.
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({ env: { DB: d1Binding(db) } }),
}));

const { default: WorksheetPage } = await import("../../src/app/worksheet/[candidateId]/page");

async function renderWorksheet(candidateId: number): Promise<string> {
  return renderToStaticMarkup(
    await WorksheetPage({ params: Promise.resolve({ candidateId: String(candidateId) }) }),
  );
}

function transparencyLinks(html: string): string[] {
  return [...html.matchAll(/<a [^>]*href="([^"]*\/transparency[^"]*)"[^>]*>How this was researched →<\/a>/g)].map((m) => m[1]);
}

function expectBanner(html: string, kind: WorksheetHonestyKind) {
  expect(html).toContain(honestyBannerText(kind));
}

function expectNoEvidenceUi(html: string) {
  expect(html).not.toContain("Evidence</h2>");
  expect(html).not.toContain("Open and confirm at least one source");
  expect(html).not.toContain("<button");
  expect(html).not.toContain("<input");
}

describe("worksheet page research-record link", () => {
  let candidateId: number;
  beforeEach(async () => {
    db = freshTestExecutor();
    candidateId = await seedArticleAndCandidate(db);
  });

  it.each([
    { kind: "supported", advisorySupport: true },
    { kind: "possible_update_weak_support", advisorySupport: false },
  ] as const)("links once alongside the evidence for $kind", async ({ kind, advisorySupport }) => {
    const claimKey = await seedPack(db, {
      status: "proposals_present",
      cards: [{ ...VERIFIED_CARD, advisorySupport }],
    });
    const html = await renderWorksheet(candidateId);
    expectBanner(html, kind);
    expect(html).toContain("Evidence</h2>");
    expect(transparencyLinks(html)).toEqual([`/articles/42/transparency?claimKey=${claimKey}`]);
  });

  it.each([
    { name: "every source was dropped", status: "proposals_present", dispositions: [{ url: "https://example.org/dropped", reason: "quote_not_found" }] },
    { name: "nothing was proposed", status: "no_proposals", dispositions: [] },
  ] as const)("links once with no evidence UI when $name", async ({ status, dispositions }) => {
    const claimKey = await seedPack(db, { status, dispositions: [...dispositions] });
    const html = await renderWorksheet(candidateId);
    expectBanner(html, "likely_stale_no_strong_source");
    expect(transparencyLinks(html)).toEqual([`/articles/42/transparency?claimKey=${claimKey}`]);
    expectNoEvidenceUi(html);
  });

  it("has no link when the claim was never researched", async () => {
    const html = await renderWorksheet(candidateId);
    expectBanner(html, "provider_unavailable");
    expect(html).not.toContain("/transparency");
    expectNoEvidenceUi(html);
  });

  it("has no link when the pack is unreadable", async () => {
    allowConsole();
    await seedUnreadablePack(db);
    const html = await renderWorksheet(candidateId);
    expectBanner(html, "provider_unavailable");
    expect(html).not.toContain("/transparency");
    expectNoEvidenceUi(html);
    expect(vi.mocked(console.error).mock.calls).toEqual([
      [expect.stringContaining("unreadable row"), expect.objectContaining({ source_revision_id: 100 })],
    ]);
  });

  it("has no link when the article changed since the research", async () => {
    await seedPack(db, { status: "proposals_present", cards: [VERIFIED_CARD] });
    await advanceArticleRevision(db);
    const html = await renderWorksheet(candidateId);
    expectBanner(html, "article_changed_since_detection");
    expect(html).not.toContain("/transparency");
    expectNoEvidenceUi(html);
  });
});
