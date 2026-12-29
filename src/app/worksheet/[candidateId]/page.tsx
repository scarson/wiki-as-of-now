// ABOUTME: Research worksheet page (server component) — assembles the WorksheetView and renders the compliance loop.
// ABOUTME: Claim + stale marker, honesty banner, revision-drift flag, evidence cards, G5 gate, snippet assembler, G12 disclosure.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { d1Executor } from "@/db/client";
import { getCandidateById } from "@/db/candidate-lookup";
import { loadWorksheetView } from "@/worksheet/load-worksheet-view";
import { wikipediaArticleUrl, wikipediaSectionUrl } from "@/wikipedia/article-url";
import { StaleSentence } from "@/app/worksheet/components/StaleSentence";
import { HonestyBanner } from "@/app/worksheet/components/HonestyBanner";
import { WorksheetClient } from "@/app/worksheet/components/WorksheetClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ candidateId: string }> }): Promise<Metadata> {
  const id = Number((await params).candidateId);
  if (!Number.isInteger(id) || id <= 0) return { title: "Page not found" };
  const candidate = await getCandidateById(d1Executor(getCloudflareContext().env.DB), id);
  return candidate === null ? { title: "Page not found" } : { title: `Worksheet: ${candidate.articleTitle}` };
}

export default async function WorksheetPage({ params }: { params: Promise<{ candidateId: string }> }) {
  const { candidateId } = await params;
  const id = Number(candidateId);
  if (!Number.isInteger(id) || id <= 0) notFound();

  const { env } = getCloudflareContext();
  const view = await loadWorksheetView(d1Executor(env.DB), id);
  if (view === null) notFound();

  const accessedDate = new Date().toISOString().slice(0, 10);

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      {view.claim.title ? (
        <>
          <h1 className="font-serif text-2xl leading-snug text-ink-white" style={{ textWrap: "balance" }}>
            <a href={wikipediaArticleUrl(view.claim.title)} target="_blank" rel="noopener noreferrer" className="text-iron-gall underline-offset-2 hover:underline">
              {view.claim.title}
            </a>
          </h1>
          <p className="mt-2 font-mono text-xs text-dust-gray">
            page {view.claim.pageId} · revision {view.claim.sourceRevisionId}
            {view.claim.sectionHeading && (
              <>
                {" · "}
                <a href={wikipediaSectionUrl(view.claim.title, view.claim.sectionHeading)} target="_blank" rel="noopener noreferrer" className="text-iron-gall underline-offset-2 hover:underline">
                  § {view.claim.sectionHeading}
                </a>
              </>
            )}
          </p>
        </>
      ) : (
        <>
          <p className="font-mono text-xs text-dust-gray">
            page {view.claim.pageId} · revision {view.claim.sourceRevisionId}
            {view.claim.sectionHeading && <> · § {view.claim.sectionHeading}</>}
          </p>
          <h1 className="mt-3 font-serif text-2xl leading-snug text-ink-white" style={{ textWrap: "balance" }}>
            Research worksheet
          </h1>
        </>
      )}

      <blockquote className="mt-4 text-[0.95rem] leading-relaxed">
        <StaleSentence sentenceText={view.claim.sentenceText} marker={view.claim.marker} year={view.claim.year} />
      </blockquote>
      <p className="mt-2 text-sm text-dust-gray">{view.claim.explanation}</p>

      <div className="mt-6">
        <HonestyBanner honesty={view.honesty} />
        {/* G6/G7 reachability: the show-your-work view (selected + dropped candidates + the LLM query log). */}
        {view.researchRecordAvailable && (
          <p className="mt-2">
            <Link
              href={`/articles/${view.claim.pageId}/transparency?claimKey=${view.claimKey}`}
              className="font-mono text-xs text-iron-gall underline-offset-2 hover:underline"
            >
              How this was researched →
            </Link>
          </p>
        )}
      </div>

      <div className="mt-8">
        <WorksheetClient view={view} accessedDate={accessedDate} />
      </div>
    </main>
  );
}
