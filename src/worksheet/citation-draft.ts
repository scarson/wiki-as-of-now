// ABOUTME: Citation-draft state — which opened source is cited, and the human-entered details held per source URL.
// ABOUTME: Pure transitions; only opened sources can be cited (G5) and details never leave the URL they were typed for (G2).
import { buildRefWikitext } from "./ref-assembler";

/** Source metadata the human types from the source page. Never the human's sentence or the model's quote (G1/G16). */
export interface CitationDetails {
  title: string;
  publisher: string;
  publishedDate: string;
}

/** A source paired with its own details — the only shape a ref is built from. */
export interface CitedSource {
  url: string;
  details: CitationDetails;
}

export interface CitationDraft {
  /** Opened-and-logged sources, in the order they were opened. */
  openedUrls: readonly string[];
  /** The one source the ref is for; null until a source is opened. */
  citedUrl: string | null;
  detailsByUrl: ReadonlyMap<string, CitationDetails>;
}

const BLANK_DETAILS: CitationDetails = { title: "", publisher: "", publishedDate: "" };

export const EMPTY_CITATION_DRAFT: CitationDraft = { openedUrls: [], citedUrl: null, detailsByUrl: new Map() };

/** Records an opened source. The first one opened becomes the cited source; later ones never change it. */
export function openSource(draft: CitationDraft, url: string): CitationDraft {
  if (draft.openedUrls.includes(url)) return draft;
  return { ...draft, openedUrls: [...draft.openedUrls, url], citedUrl: draft.citedUrl ?? url };
}

/** Cites the source the human chose. An unopened source is refused (G5). */
export function chooseCitedSource(draft: CitationDraft, url: string): CitationDraft {
  if (!draft.openedUrls.includes(url)) return draft;
  return { ...draft, citedUrl: url };
}

/** Merges typed details into the given source's own entry. An unopened source is refused (G5). */
export function editCitationDetails(
  draft: CitationDraft,
  url: string,
  edit: Partial<CitationDetails>,
): CitationDraft {
  if (!draft.openedUrls.includes(url)) return draft;
  const details = { ...(draft.detailsByUrl.get(url) ?? BLANK_DETAILS), ...edit };
  return { ...draft, detailsByUrl: new Map(draft.detailsByUrl).set(url, details) };
}

export function citedSource(draft: CitationDraft): CitedSource | null {
  if (draft.citedUrl === null) return null;
  return { url: draft.citedUrl, details: draft.detailsByUrl.get(draft.citedUrl) ?? BLANK_DETAILS };
}

/** Builds the mechanical ref for one source from that source's own details; an untyped title falls back to the URL. */
export function buildCitationRef({ url, details }: CitedSource, accessedDate: string): string {
  return buildRefWikitext({
    url,
    title: details.title.trim() || url,
    publisher: details.publisher.trim() || undefined,
    publishedDate: details.publishedDate.trim() || undefined,
    accessedDate,
  });
}
