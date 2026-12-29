// ABOUTME: The snippet assembler — the HUMAN writes the sentence; the tool mechanically builds the <ref> from metadata.
// ABOUTME: The textarea value is NEVER passed to buildCitationRef (G1/G16); a hint discourages pasting the model's quote.
"use client";

import { useMemo, useState } from "react";
import { buildCitationRef, type CitationDetails, type CitedSource } from "@/worksheet/citation-draft";

interface SnippetAssemblerProps {
  /** The real, opened source the human is citing (from a verified evidence card), with the details typed for it. */
  source: CitedSource;
  /** Every opened source, in the order opened — the human chooses among them once there are two or more (G5). */
  openedUrls: readonly string[];
  /** Today, in ISO date form — the access date for the citation. */
  accessedDate: string;
  onChooseSource: (url: string) => void;
  onEditDetails: (url: string, edit: Partial<CitationDetails>) => void;
}

export function SnippetAssembler({
  source,
  openedUrls,
  accessedDate,
  onChooseSource,
  onEditDetails,
}: SnippetAssemblerProps) {
  const [sentence, setSentence] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  // The ref is built ONLY from deterministic source metadata — NEVER from `sentence` (G1/G16).
  const ref = useMemo(() => buildCitationRef(source, accessedDate), [source, accessedDate]);

  async function copy() {
    // Copy the human's sentence followed by the mechanical ref — the two are assembled here, never auto-fused upstream.
    // writeText rejects in ordinary conditions (window unfocused, permission denied) — surface that
    // instead of leaving the button silently inert.
    try {
      await navigator.clipboard.writeText(`${sentence.trim()}${ref}`);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
    window.setTimeout(() => setCopyState("idle"), 1500);
  }

  return (
    <section className="rounded-lg border border-hairline-gray bg-shelf-gray p-4">
      <h3 className="font-serif text-base text-ink-white">Write the sentence in your own words</h3>
      <p className="mt-1 text-xs text-dust-gray">
        You write the sentence; the citation below is built mechanically from the source details. Do not paste the
        source quote as your sentence — summarize the fact in your own words.
      </p>
      <textarea
        value={sentence}
        onChange={(e) => setSentence(e.target.value)}
        placeholder="Write the updated sentence here, in your own words…"
        aria-label="Your sentence"
        rows={3}
        className="mt-3 w-full rounded-md border border-hairline-gray bg-transparent px-3 py-2 text-sm text-body-gray outline-none"
      />

      {openedUrls.length > 1 && (
        <fieldset className="mt-4">
          <legend className="text-xs text-dust-gray">Source to cite</legend>
          {openedUrls.map((url) => (
            <label key={url} className="mt-2 flex items-start gap-2 text-sm text-body-gray">
              <input
                type="radio"
                name="cited-source"
                value={url}
                checked={url === source.url}
                onChange={() => onChooseSource(url)}
                className="mt-0.5 accent-[var(--ledger-olive)]"
              />
              <span className="font-mono text-xs break-all">{url}</span>
            </label>
          ))}
        </fieldset>
      )}

      <p className="mt-4 text-xs text-dust-gray">
        Citation details for <span className="font-mono text-body-gray break-all">{source.url}</span>
      </p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-dust-gray">
          Source title
          <input
            value={source.details.title}
            onChange={(e) => onEditDetails(source.url, { title: e.target.value })}
            placeholder="Title shown on the source page"
            className="mt-1 w-full rounded-md border border-hairline-gray bg-transparent px-3 py-2 text-sm text-body-gray outline-none"
          />
        </label>
        <label className="text-xs text-dust-gray">
          Publisher (optional)
          <input
            value={source.details.publisher}
            onChange={(e) => onEditDetails(source.url, { publisher: e.target.value })}
            placeholder="Publishing organization"
            className="mt-1 w-full rounded-md border border-hairline-gray bg-transparent px-3 py-2 text-sm text-body-gray outline-none"
          />
        </label>
        <label className="text-xs text-dust-gray">
          Published date (optional — confirm against the source)
          <input
            value={source.details.publishedDate}
            onChange={(e) => onEditDetails(source.url, { publishedDate: e.target.value })}
            placeholder="YYYY-MM-DD"
            className="mt-1 w-full rounded-md border border-hairline-gray bg-transparent px-3 py-2 text-sm text-body-gray outline-none"
          />
        </label>
      </div>

      <p className="mt-4 text-xs text-dust-gray">Mechanical citation (built from the metadata above):</p>
      <pre className="mt-1 overflow-x-auto rounded-md border border-hairline-gray bg-archive-black px-3 py-2 font-mono text-xs text-body-gray">
        {ref}
      </pre>

      <button
        type="button"
        onClick={copy}
        className="mt-3 rounded-md border border-hairline-gray px-3 py-1.5 text-sm text-dust-gray transition"
      >
        {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed — try again" : "Copy sentence + citation"}
      </button>
      <span role="status" className="sr-only">
        {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : ""}
      </span>
    </section>
  );
}
