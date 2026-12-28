// ABOUTME: Client orchestrator for the worksheet — holds per-source G5 open-state and reveals the assembler/disclosure.
// ABOUTME: The snippet assembler + disclosure are gated behind at least one opened+logged source (G5); thin glue only.
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  EMPTY_CITATION_DRAFT,
  chooseCitedSource,
  citedSource,
  editCitationDetails,
  openSource,
} from "@/worksheet/citation-draft";
import type { WorksheetView } from "@/worksheet/view-types";
import { EvidenceCard } from "./EvidenceCard";
import { SourceOpenGate } from "./SourceOpenGate";
import { SnippetAssembler } from "./SnippetAssembler";
import { DisclosureSummary } from "./DisclosureSummary";

interface WorksheetClientProps {
  view: WorksheetView;
  accessedDate: string;
}

export function WorksheetClient({ view, accessedDate }: WorksheetClientProps) {
  const [draft, setDraft] = useState(EMPTY_CITATION_DRAFT);
  const source = citedSource(draft);

  if (view.cards.length === 0) {
    return null; // no verbatim cards to act on; the honesty banner already explains why
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="font-serif text-lg text-ink-white">Evidence</h2>
          {/* G6/G7 reachability: the show-your-work view (selected + dropped candidates + the LLM query log). */}
          <Link
            href={`/articles/${view.claim.pageId}/transparency?claimKey=${view.claimKey}`}
            className="font-mono text-xs text-iron-gall underline-offset-2 hover:underline"
          >
            How this was researched →
          </Link>
        </div>
        {view.cards.map((card) => (
          <div key={card.url}>
            <EvidenceCard card={card} />
            <SourceOpenGate
              claimKey={view.claimKey}
              sourceRevisionId={view.claim.sourceRevisionId}
              url={card.url}
              opened={draft.openedUrls.includes(card.url)}
              onOpened={(url) => setDraft((prev) => openSource(prev, url))}
            />
          </div>
        ))}
      </section>

      {source ? (
        <>
          <SnippetAssembler
            source={source}
            openedUrls={draft.openedUrls}
            accessedDate={accessedDate}
            onChooseSource={(url) => setDraft((prev) => chooseCitedSource(prev, url))}
            onEditDetails={(url, edit) => setDraft((prev) => editCitationDetails(prev, url, edit))}
          />
          <DisclosureSummary
            modelVersion={view.modelVersion}
            sectionHeading={view.claim.sectionHeading}
            // The assembler builds one ref for one source, however many sources are opened.
            refCount={1}
          />
        </>
      ) : (
        <p className="text-sm text-dust-gray">
          Open and confirm at least one source above to build a citation.
        </p>
      )}
    </div>
  );
}
