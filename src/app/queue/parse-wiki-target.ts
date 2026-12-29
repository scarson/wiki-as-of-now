// ABOUTME: Normalizes a pasted Wikipedia article URL OR a bare title into a clean article title.
// ABOUTME: Pure + shared by the capture form (client pre-validation) and capture route (server authority).
export type ParseResult = { ok: true; title: string } | { ok: false; reason: string };

/** The hosts that serve English Wikipedia articles, the only edition the tool reads. */
const ENGLISH_HOST = /^(?:(?:www|en|en\.m)\.)?wikipedia\.org$/i;

/** What to tell the user about a target that parseWikiTarget refused. */
export function targetErrorMessage(reason: string): string {
  return reason === "not_english"
    ? "Only English Wikipedia (en.wikipedia.org) is supported."
    : "Paste a Wikipedia article title or a /wiki/ URL.";
}

export function parseWikiTarget(raw: string): ParseResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { ok: false, reason: "empty" };
  if (/^https?:\/\//i.test(trimmed)) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return { ok: false, reason: "invalid_url" };
    }
    if (!/(^|\.)wikipedia\.org$/i.test(url.hostname)) return { ok: false, reason: "not_wikipedia" };
    // The same title on another edition can be a different subject, so it is not looked up on this one.
    if (!ENGLISH_HOST.test(url.hostname)) return { ok: false, reason: "not_english" };
    const m = url.pathname.match(/^\/wiki\/(.+)$/);
    if (!m) return { ok: false, reason: "not_an_article_url" };
    let decoded: string;
    try {
      decoded = decodeURIComponent(m[1]);
    } catch {
      return { ok: false, reason: "invalid_url" };
    }
    const title = decoded.replace(/_/g, " ").trim();
    return title.length > 0 ? { ok: true, title } : { ok: false, reason: "empty_title" };
  }
  return { ok: true, title: trimmed };
}
