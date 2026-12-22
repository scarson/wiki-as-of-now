// ABOUTME: The snippet assembler — the HUMAN writes the sentence; the tool mechanically builds the <ref> from metadata.
// ABOUTME: The textarea value is NEVER passed to buildRefWikitext (G1/G16); a hint discourages pasting the model's quote.
"use client";

import { useMemo, useState } from "react";
import { buildRefWikitext } from "@/worksheet/ref-assembler";
import { detailsFor, withDetail, type DetailsByUrl } from "@/worksheet/citation-source";

interface SnippetAssemblerProps {
  /** A real, opened source URL the human is citing (from a verified evidence card). */
  url: string;
  /** Every source opened so far — the only ones that may be cited (G5). */
  openedUrls: string[];
  onChooseUrl: (url: string) => void;
  /** Today, in ISO date form — the access date for the citation. */
  accessedDate: string;
}

export function SnippetAssembler({ url, openedUrls, onChooseUrl, accessedDate }: SnippetAssemblerProps) {
  const [sentence, setSentence] = useState("");
  const [detailsByUrl, setDetailsByUrl] = useState<DetailsByUrl>({});
  const { title, publisher, publishedDate } = detailsFor(detailsByUrl, url);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  // The ref is built ONLY from deterministic source metadata — NEVER from `sentence` (G1/G16).
  const ref = useMemo(
    () =>
      buildRefWikitext({
        url,
        title: title.trim() || url,
        publisher: publisher.trim() || undefined,
        publishedDate: publishedDate.trim() || undefined,
        accessedDate,
      }),
    [url, title, publisher, publishedDate, accessedDate],
  );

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
        <label className="mt-4 block text-xs text-dust-gray">
          Source to cite
          <select
            value={url}
            onChange={(e) => onChooseUrl(e.target.value)}
            className="mt-1 block w-full rounded-md border border-hairline-gray bg-transparent px-3 py-2 font-mono text-xs text-body-gray outline-none"
          >
            {openedUrls.map((opened) => (
              <option key={opened} value={opened} className="bg-archive-black">
                {opened}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-dust-gray">
          Source title
          <input
            value={title}
            onChange={(e) => setDetailsByUrl((prev) => withDetail(prev, url, { title: e.target.value }))}
            placeholder="Title shown on the source page"
            className="mt-1 w-full rounded-md border border-hairline-gray bg-transparent px-3 py-2 text-sm text-body-gray outline-none"
          />
        </label>
        <label className="text-xs text-dust-gray">
          Publisher (optional)
          <input
            value={publisher}
            onChange={(e) => setDetailsByUrl((prev) => withDetail(prev, url, { publisher: e.target.value }))}
            placeholder="Publishing organization"
            className="mt-1 w-full rounded-md border border-hairline-gray bg-transparent px-3 py-2 text-sm text-body-gray outline-none"
          />
        </label>
        <label className="text-xs text-dust-gray">
          Published date (optional — confirm against the source)
          <input
            value={publishedDate}
            onChange={(e) => setDetailsByUrl((prev) => withDetail(prev, url, { publishedDate: e.target.value }))}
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
