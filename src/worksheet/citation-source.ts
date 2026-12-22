// ABOUTME: Picks the opened source the snippet assembler cites and keeps hand-entered details bound to their own URL.
// ABOUTME: Pure; a citation must never pair one source's URL with details typed for another (G2), and only opened sources qualify (G5).

/** Source details the human reads off the opened page and types in. */
export interface SourceDetails {
  title: string;
  publisher: string;
  publishedDate: string;
}

export type DetailsByUrl = Readonly<Record<string, SourceDetails>>;

const BLANK_DETAILS: SourceDetails = { title: "", publisher: "", publishedDate: "" };

/** The human's choice if that source has been opened; otherwise the source opened first. */
export function citationTarget(openedUrls: ReadonlySet<string>, chosenUrl: string | null): string | null {
  if (chosenUrl !== null && openedUrls.has(chosenUrl)) return chosenUrl;
  // A Set iterates in insertion order, so the first value is the first source opened.
  for (const url of openedUrls) return url;
  return null;
}

export function detailsFor(details: DetailsByUrl, url: string): SourceDetails {
  return Object.hasOwn(details, url) ? details[url] : BLANK_DETAILS;
}

export function withDetail(details: DetailsByUrl, url: string, change: Partial<SourceDetails>): DetailsByUrl {
  return { ...details, [url]: { ...detailsFor(details, url), ...change } };
}
