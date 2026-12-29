// ABOUTME: Hardened fetch of an arbitrary (untrusted) source URL → branded UntrustedSourceText.
// ABOUTME: SSRF guard, redirect rejection, streaming decompressed-byte cap, charset decode, htmlparser2 extraction.

// Named residual (accepted; consistent with design §2 and canonicalize-url.ts):
// DNS-rebinding / TOCTOU — the host guard is string-level at the URL supplied by the caller; there is
// no resolve-then-pin step in Workers. A name that resolves to a blocked IP after the guard passes is
// out of scope. Deprecated IPv4-compatible ::/96 IPv6 addresses (e.g. [::7f00:1]) are also a named
// residual — ipaddr.js classifies them as "unicast"; they do not route to the embedded IPv4 on modern stacks.

import { Parser as HtmlParser } from "htmlparser2";
import { canonicalizeUrl } from "./canonicalize-url";
import { normalizeForVerbatim } from "./normalize";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

declare const __brand: unique symbol;
export type UntrustedSourceText = string & { readonly [__brand]: "UntrustedSourceText" };

export type SourceFetchFailureReason =
  | "blocked_scheme"
  | "blocked_host"
  | "redirect_not_allowed"
  | "timeout"
  | "too_large"
  | "unsupported_content_type"
  | "decode_error"
  | "http_error"
  | "network_error"
  | "empty_after_extraction";

export type SourceFetchResult =
  | { ok: true; text: UntrustedSourceText }
  | { ok: false; reason: SourceFetchFailureReason; /** The HTTP status, on "http_error". */ status?: number };

/** True for a fetch failure that says nothing about the page itself and may clear on a later attempt. */
export function mayClearLater(failure: { reason: SourceFetchFailureReason; status?: number }): boolean {
  if (failure.reason === "timeout" || failure.reason === "network_error") return true;
  const { status } = failure;
  return status !== undefined && (status === 408 || status === 429 || status >= 500);
}

/** Injected transport seam — lets tests supply a fake without touching real network. */
export type FetchImpl = (
  url: string,
  init: { headers: Record<string, string>; signal: AbortSignal; redirect: "manual" },
) => Promise<{ status: number; headers: Headers; body: ReadableStream<Uint8Array> | null }>;

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum decompressed bytes to accumulate before aborting (2 MB). */
const DEFAULT_MAX_SOURCE_BYTES = 2_000_000;

/** Default fetch timeout in milliseconds (10 s). */
const DEFAULT_FETCH_TIMEOUT_MS = 10_000;

const DEFAULT_USER_AGENT =
  "WikiAsOfNow/1.0 (research-verify; +https://github.com/scarson/wiki-as-of-now)";

// ---------------------------------------------------------------------------
// HTML tags — inline vs block (for separator insertion)
// ---------------------------------------------------------------------------

// Tags that are TEXT-LEVEL inline runs — they do NOT insert a block boundary.
// Everything not in this set (including unknown/custom elements) is treated as
// a block-level separator (more separators = safe false-drops; too few = dangerous false-accepts).
// This set is deliberately RESTRICTED to genuine text-level/phrasing elements. Reader-distinct
// widgets and replaced elements are NOT here — treating them as inline would let a quote bridge a
// reader-visible boundary (cross-block forgery, same class as <br>): a <br> line break; form widgets
// (<button>/<select>/<option>/<optgroup>/<textarea>/<output>/<label>); replaced/embedded elements
// (<img>/<input>/<object>/<map>). Each of those falls through to separator-insertion instead.
const INLINE_TAGS = new Set([
  "a", "abbr", "acronym", "b", "bdo", "bdi", "big", "cite",
  "code", "data", "del", "dfn", "em", "i", "ins", "kbd",
  "mark", "q", "rp", "rt", "ruby", "s", "samp", "small", "span", "strong",
  "sub", "sup", "time", "tt", "u", "var",
]);

// Subtrees whose text content must be completely suppressed (not just skipped).
const SKIP_SUBTREES = new Set(["script", "style", "head", "title", "template", "datalist"]);

// Elements the HTML standard allows inside <head>. Any other start tag ends the head implicitly,
// so a page that omits </head> and <body> still yields its body text.
const HEAD_CONTENT_TAGS = new Set([
  "base", "basefont", "bgsound", "link", "meta", "noframes", "noscript", "script", "style",
  "template", "title",
]);

// Elements that render the line breaks in their source text.
const PREFORMATTED_TAGS = new Set(["pre", "textarea", "xmp", "listing", "plaintext"]);

// The parser searches and shifts its list of open elements for each tag, so unbounded nesting takes
// quadratic time on a hostile page. 512 is the depth at which browsers stop nesting.
const MAX_OPEN_ELEMENTS = 512;

// ---------------------------------------------------------------------------
// Charset helpers
// ---------------------------------------------------------------------------

/** Extract charset name from a Content-Type header value, or null if absent. */
function charsetFromContentType(ct: string): string | null {
  // Match charset=<value> (case-insensitive, quoted or unquoted)
  const m = ct.match(/;\s*charset\s*=\s*"?([^";,\s]+)"?/i);
  return m ? m[1].toLowerCase() : null;
}

// Labels seen in the wild that the Encoding Standard does not register.
const CHARSET_ALIASES: Record<string, string> = {
  "latin-1": "iso-8859-1",
  "usascii": "us-ascii",
  "win1252": "windows-1252",
};

/**
 * Resolve a charset label to the encoding TextDecoder would use for it, or null when no decoder
 * recognizes it. Different labels for one encoding (iso-8859-1 and windows-1252) resolve alike.
 */
function resolveEncoding(label: string): string | null {
  const lower = label.toLowerCase();
  const dashed = lower.replace(/_/g, "-");
  for (const candidate of [lower, dashed, CHARSET_ALIASES[dashed]]) {
    if (candidate === undefined) continue;
    try {
      return new TextDecoder(candidate).encoding;
    } catch {
      // Not a registered label — try the next spelling.
    }
  }
  return null;
}

/** Return true unless both charset labels resolve to the same encoding. */
function charsetsConflict(a: string, b: string): boolean {
  const encoding = resolveEncoding(a);
  return encoding === null || encoding !== resolveEncoding(b);
}

// ---------------------------------------------------------------------------
// Meta-charset extraction via a lightweight two-pass HTML pre-scan
// ---------------------------------------------------------------------------

/**
 * Scan the first ~4 KB of decoded HTML text for a <meta charset> or
 * <meta http-equiv=content-type> declaration and return the charset string,
 * or null if none found.
 */
function extractMetaCharset(html: string): string | null {
  // Only scan the head portion to keep it fast and avoid false positives in body.
  // Scan up to 4 KB (enough to cover any real <head>).
  const head = html.slice(0, 4096);

  // <meta charset="...">
  const metaCharset = head.match(
    /<meta\s[^>]*charset\s*=\s*["']?([^"'\s/>]+)["']?/i,
  );
  if (metaCharset) return metaCharset[1].toLowerCase();

  // <meta http-equiv="content-type" content="text/html; charset=...">
  const metaEquiv = head.match(
    /<meta\s[^>]*http-equiv\s*=\s*["']?content-type["']?[^>]*content\s*=\s*["']([^"']+)["']/i,
  );
  if (metaEquiv) {
    const charset = charsetFromContentType(metaEquiv[1]);
    if (charset) return charset;
  }

  // Also try reversed attribute order: content=... http-equiv=content-type
  const metaEquiv2 = head.match(
    /<meta\s[^>]*content\s*=\s*["']([^"']+)["'][^>]*http-equiv\s*=\s*["']?content-type["']/i,
  );
  if (metaEquiv2) {
    const charset = charsetFromContentType(metaEquiv2[1]);
    if (charset) return charset;
  }

  return null;
}

// ---------------------------------------------------------------------------
// HTML text extraction via htmlparser2
// ---------------------------------------------------------------------------

/**
 * Check whether an attribute set marks the element as hidden to readers.
 * Defense-in-depth: hidden attribute, aria-hidden="true", display:none, visibility:hidden.
 */
function isHiddenByAttrs(attrs: Record<string, string>): boolean {
  if ("hidden" in attrs) return true;
  if (attrs["aria-hidden"] === "true") return true;
  const style = attrs["style"] ?? "";
  if (/display\s*:\s*none/i.test(style)) return true;
  if (/visibility\s*:\s*hidden/i.test(style)) return true;
  return false;
}

/** True when an element renders the line breaks in its source text, by tag or by inline style. */
function preservesLineBreaks(name: string, attrs: Record<string, string>): boolean {
  return PREFORMATTED_TAGS.has(name) || /white-space(?:-collapse)?\s*:\s*(?:pre|break-spaces)/i.test(attrs["style"] ?? "");
}

/** True when an element's edges may be a visible boundary: any tag not known to be inline, or one styled out of the line. */
function isBlock(name: string, attrs: Record<string, string>): boolean {
  if (!INLINE_TAGS.has(name)) return true;
  const display = /(?:^|;)\s*display\s*:\s*([a-z-]+)/i.exec(attrs["style"] ?? "");
  return display !== null && display[1].toLowerCase() !== "inline";
}

/** What applies to text directly inside one open element. */
interface OpenElement {
  /** Inside <script>, <style>, <head> or a hidden element: no text is emitted. */
  suppressed: boolean;
  /** Inside an element whose source line breaks are visible to readers. */
  preformatted: boolean;
  /** Emits a block boundary at its edges. */
  block: boolean;
  /** A <head> that nothing has ended yet. */
  openHead: boolean;
}

/**
 * Extract readable text from an HTML string using htmlparser2.
 * - Emits TEXT-NODE text only (never attribute values or comment text).
 * - Drops <script>, <style>, <head> subtrees entirely.
 * - Inserts a block boundary (\n) around block-level elements.
 * - Unknown/custom elements default to block-separator behavior.
 * - Drops text inside elements with hidden/aria-hidden/display:none/visibility:hidden.
 * - Collapses source whitespace inside text to one space, as a browser renders it, except where the
 *   element preserves line breaks. A line wrap in the source is therefore not a block boundary, unless it
 *   is all there is between two tags: CSS often sets such neighbours apart (a date and a title, menu items).
 * - htmlparser2 decodes HTML entities automatically in text nodes.
 * - Stops at MAX_OPEN_ELEMENTS nested elements and returns the text read so far.
 */
function extractTextFromHtml(html: string): string {
  const parts: string[] = [];

  // One entry per open element, so whatever closes restores exactly the state its parent had.
  const stack: OpenElement[] = [{ suppressed: false, preformatted: false, block: false, openHead: false }];
  let afterTag = false;
  // A line wrap seen straight after a tag. Whether it is a boundary depends on whether a tag comes next.
  let pendingWrap = false;

  const atTag = () => {
    if (pendingWrap) parts.push("\n");
    pendingWrap = false;
    afterTag = true;
  };

  const parser = new HtmlParser(
    {
      onopentag(name: string, attrs: Record<string, string>) {
        if (stack.length > MAX_OPEN_ELEMENTS) {
          parser.pause();
          return;
        }
        atTag();
        const parent = stack[stack.length - 1];
        if (parent.openHead && !HEAD_CONTENT_TAGS.has(name)) {
          // The head ended without a closing tag; what follows belongs to the element around it.
          parent.openHead = false;
          parent.suppressed = stack[stack.length - 2].suppressed;
        }
        const element: OpenElement = {
          suppressed: parent.suppressed || SKIP_SUBTREES.has(name) || isHiddenByAttrs(attrs),
          preformatted: parent.preformatted || preservesLineBreaks(name, attrs),
          block: isBlock(name, attrs),
          openHead: name === "head" && !parent.suppressed,
        };
        stack.push(element);
        if (element.block && !element.suppressed) parts.push("\n");
      },

      ontext(text: string) {
        const { suppressed, preformatted } = stack[stack.length - 1];
        if (suppressed) return;
        if (preformatted) {
          parts.push(text);
          return;
        }
        if ((afterTag || pendingWrap) && /^[ \t\n\f\r]*$/.test(text) && /[\n\r]/.test(text)) {
          pendingWrap = true;
        } else {
          if (pendingWrap) parts.push(" ");
          pendingWrap = false;
          parts.push(text.replace(/[ \t\n\f\r]+/g, " "));
        }
        afterTag = false;
      },

      onclosetag() {
        atTag();
        const element = stack.pop() as OpenElement;
        if (element.block && !element.suppressed) parts.push("\n");
      },

      // Never emit comment content — oncomment is intentionally absent.
    },
    {
      // Decode HTML entities in text nodes (htmlparser2 default: true).
      decodeEntities: true,
      // lowerCaseTags: ensures our Set lookups work correctly.
      lowerCaseTags: true,
      // lowerCaseAttributeNames: for hidden/aria-hidden/style lookups.
      lowerCaseAttributeNames: true,
    },
  );

  parser.write(html);
  parser.end();

  return parts.join("");
}

// ---------------------------------------------------------------------------
// Main implementation
// ---------------------------------------------------------------------------

/**
 * Fetch an untrusted source URL and return normalized, extracted text.
 *
 * Security hardening (in order):
 * 1. Scheme + SSRF guard via canonicalizeUrl — rejects before any network I/O.
 * 2. Request headers: Accept-Encoding: identity (prevents compression bombs); User-Agent.
 * 3. Redirects are never followed — any 3xx status rejected; non-2xx → http_error.
 * 4. Content-type allowlist: only text/html and text/plain proceed.
 * 5. Streaming decompressed-byte cap (DEFAULT_MAX_SOURCE_BYTES) — never trusts Content-Length.
 * 6. Real AbortController timeout (DEFAULT_FETCH_TIMEOUT_MS).
 * 7. Charset decode with TextDecoder fatal mode; header charset wins over meta charset on conflict.
 * 8. HTML extraction via htmlparser2 (text nodes only); text/plain passthrough.
 * 9. Empty-after-extraction check.
 */
export async function fetchSourceText(
  url: string,
  opts: { fetchImpl: FetchImpl; userAgent?: string; now?: Date },
): Promise<SourceFetchResult> {
  // -------------------------------------------------------------------------
  // Step 1 — Scheme + SSRF guard
  // -------------------------------------------------------------------------
  const canonical = canonicalizeUrl(url);
  if (!canonical.ok) {
    // Distinguish blocked_scheme from blocked_host:
    // If the URL at least parses and its protocol is not https:, it's a scheme issue.
    // Otherwise (bad host, blocked IP, bad userinfo, non-parseable) → blocked_host.
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:") {
        return { ok: false, reason: "blocked_scheme" };
      }
    } catch {
      // URL didn't parse at all → blocked_host (no valid scheme either)
      return { ok: false, reason: "blocked_host" };
    }
    return { ok: false, reason: "blocked_host" };
  }

  // -------------------------------------------------------------------------
  // Step 6 — Abort controller (timeout)
  // -------------------------------------------------------------------------
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, DEFAULT_FETCH_TIMEOUT_MS);

  // -------------------------------------------------------------------------
  // Steps 2–10 — Network I/O under the abort signal
  // -------------------------------------------------------------------------
  // Detach before calling: `opts.fetchImpl(...)` would pass `opts` as the receiver, and workerd's
  // global fetch validates its receiver (TypeError: Illegal invocation). A bare call is receiver-neutral.
  const { fetchImpl } = opts;
  let response: Awaited<ReturnType<FetchImpl>>;
  try {
    response = await fetchImpl(url, {
      headers: {
        "User-Agent": opts.userAgent ?? DEFAULT_USER_AGENT,
        "Accept-Encoding": "identity",
      },
      signal: controller.signal,
      // Surface a 3xx to the status check below instead of following it: the scheme, SSRF and
      // circular-source checks only ever see the URL passed in. ("error" is not supported by workerd.)
      redirect: "manual",
    });
  } catch (err) {
    clearTimeout(timeoutHandle);
    // If the abort fired before fetchImpl resolved, the rejection is the timeout.
    if (controller.signal.aborted) {
      return { ok: false, reason: "timeout" };
    }
    // Suppress the error — it's already captured in the return value.
    void err;
    return { ok: false, reason: "network_error" };
  }

  // -------------------------------------------------------------------------
  // Step 3 — Redirect and HTTP error handling
  // -------------------------------------------------------------------------
  const { status } = response;
  if (status >= 300 && status <= 399) {
    clearTimeout(timeoutHandle);
    return { ok: false, reason: "redirect_not_allowed" };
  }
  if (status < 200 || status > 299) {
    clearTimeout(timeoutHandle);
    return { ok: false, reason: "http_error", status };
  }

  // -------------------------------------------------------------------------
  // Step 4 — Content-type allowlist
  // -------------------------------------------------------------------------
  const contentTypeHeader = response.headers.get("content-type") ?? "";
  const mimeType = contentTypeHeader.split(";")[0].trim().toLowerCase();
  if (mimeType !== "text/html" && mimeType !== "text/plain") {
    clearTimeout(timeoutHandle);
    // Do not consume the body.
    return { ok: false, reason: "unsupported_content_type" };
  }
  const explicitHeaderCharset = charsetFromContentType(contentTypeHeader); // null when the header omits charset

  // -------------------------------------------------------------------------
  // Steps 5 + 6 — Streaming read with decompressed-byte cap + timeout abort
  // -------------------------------------------------------------------------
  if (response.body === null) {
    clearTimeout(timeoutHandle);
    return { ok: false, reason: "empty_after_extraction" };
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  let timedOut = false;
  let tooLarge = false;
  let readFailed = false;

  const reader = response.body.getReader();

  // Build a promise that resolves when the AbortController fires.
  // This lets us race each chunk-read against the abort signal so the loop
  // unblocks even when the underlying stream's pull() hangs indefinitely.
  let signalReject!: (reason: unknown) => void;
  const abortPromise = new Promise<never>((_res, rej) => {
    signalReject = rej;
  });
  const onAbort = () => signalReject(new Error("aborted"));
  controller.signal.addEventListener("abort", onAbort, { once: true });

  try {
    while (true) {
      // Check if abort fired (timeout) before each chunk read.
      if (controller.signal.aborted) {
        timedOut = true;
        reader.cancel().catch(() => { /* ignore cancel errors */ });
        break;
      }

      let done: boolean;
      let value: Uint8Array | undefined;
      try {
        // Race the chunk read against the abort signal so that a hanging stream
        // doesn't prevent the timeout from firing.
        const result = await Promise.race([reader.read(), abortPromise]);
        ({ done, value } = result);
      } catch {
        // The abort promise rejected (timeout) or read() threw.
        if (controller.signal.aborted) {
          timedOut = true;
        } else {
          readFailed = true;
        }
        reader.cancel().catch(() => { /* ignore cancel errors */ });
        break;
      }

      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > DEFAULT_MAX_SOURCE_BYTES) {
        tooLarge = true;
        controller.abort();
        reader.cancel().catch(() => { /* ignore cancel errors */ });
        break;
      }
      chunks.push(value);
    }
  } finally {
    clearTimeout(timeoutHandle);
    controller.signal.removeEventListener("abort", onAbort);
    // Release the lock if still held.
    try {
      reader.releaseLock();
    } catch {
      // Already released or stream already closed — ignore.
    }
  }

  if (tooLarge) return { ok: false, reason: "too_large" };
  if (timedOut) return { ok: false, reason: "timeout" };
  // The bytes read so far are a prefix of the page; reporting them as the page would record quotes
  // from the missing part as absent.
  if (readFailed) return { ok: false, reason: "network_error" };

  // -------------------------------------------------------------------------
  // Step 7 — Charset decode
  // -------------------------------------------------------------------------
  // Assemble the raw bytes.
  const totalLen = chunks.reduce((s, c) => s + c.byteLength, 0);
  const raw = new Uint8Array(totalLen);
  let offset = 0;
  for (const chunk of chunks) {
    raw.set(chunk, offset);
    offset += chunk.byteLength;
  }

  // Find a <meta charset> (HTML only) via an ASCII-safe pre-scan of the head region.
  // latin1 maps every byte 1:1 and never throws, so it is safe purely for locating the tag
  // (we do NOT use this probe as the decoded content — only to read the declaration).
  let metaCharset: string | null = null;
  if (mimeType === "text/html") {
    const headProbe = new TextDecoder("latin1").decode(raw.subarray(0, 4096));
    metaCharset = extractMetaCharset(headProbe);
  }

  // header-wins when the header explicitly declares a charset; an explicit meta that CONFLICTS
  // with an explicit header is a charset-confusion signal → fail closed (decode_error). When the
  // header is SILENT, honor the page's own <meta> declaration (it is the only declaration) rather
  // than assuming utf-8 and false-dropping a legitimate meta-only legacy page; default to utf-8.
  let finalCharset: string;
  if (explicitHeaderCharset !== null) {
    if (metaCharset !== null && charsetsConflict(explicitHeaderCharset, metaCharset)) {
      return { ok: false, reason: "decode_error" };
    }
    finalCharset = explicitHeaderCharset;
  } else {
    finalCharset = metaCharset ?? "utf-8";
  }

  // Decode with the resolved charset in fatal mode (malformed sequences → throw → decode_error).
  const encoding = resolveEncoding(finalCharset);
  if (encoding === null) return { ok: false, reason: "decode_error" };
  let decoded: string;
  try {
    decoded = new TextDecoder(encoding, { fatal: true }).decode(raw);
  } catch {
    return { ok: false, reason: "decode_error" };
  }

  // -------------------------------------------------------------------------
  // Step 8 — Extraction
  // -------------------------------------------------------------------------
  let rawText: string;
  if (mimeType === "text/html") {
    rawText = extractTextFromHtml(decoded);
  } else {
    // text/plain — body IS the content (no markup parsing).
    rawText = decoded;
  }

  // Run through the shared normalization contract.
  const normalized = normalizeForVerbatim(rawText);

  // -------------------------------------------------------------------------
  // Step 9 — Empty-after-extraction guard
  // -------------------------------------------------------------------------
  if (normalized.trim() === "") {
    return { ok: false, reason: "empty_after_extraction" };
  }

  // Brand the result.
  return { ok: true, text: normalized as UntrustedSourceText };
}
