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

  // G6/G7 reachability: the show-your-work view (selected + dropped candidates + the LLM query log).
  const researchLink = (
    <Link
      href={`/articles/${view.claim.pageId}/transparency?claimKey=${view.claimKey}`}
      className="font-mono text-xs text-iron-gall underline-offset-2 hover:underline"
    >
      How this was researched →
    </Link>
  );

  if (view.cards.length === 0) {
    // No verbatim cards to act on; the honesty banner already explains why. A pack that exists but surfaced
    // nothing (modelVersion is set) still has dropped candidates and queries to audit.
    return view.modelVersion === null ? null : researchLink;
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="font-serif text-lg text-ink-white">Evidence</h2>
          {researchLink}
        </div>
        {/* Keyed by position: one page can supply two quotes, so a URL does not identify a card. */}
        {view.cards.map((card, i) => (
          <div key={i}>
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
