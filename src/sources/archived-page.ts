// ABOUTME: Reads one archived web response into page text, title and declared publication date.
// ABOUTME: Text extraction is the production source reader's, so a quote found here passes the same verbatim check.
import { gunzipSync } from "node:zlib";
import { Parser } from "htmlparser2";
import { fetchSourceText, type SourceFetchFailureReason } from "../research/source-fetch";

export interface ArchivedResponse {
  status: number;
  headers: Headers;
  body: Buffer;
}

export type ArchivedPage =
  | { ok: true; text: string; title: string; published: string }
  | { ok: false; reason: SourceFetchFailureReason | "damaged_record" };

const MAX_RECORD_BYTES = 16_000_000;
const BLANK_LINE = Buffer.from("\r\n\r\n");

export function parseArchivedResponse(gz: Buffer): ArchivedResponse | null {
  let raw: Buffer;
  try {
    raw = gunzipSync(gz, { maxOutputLength: MAX_RECORD_BYTES });
  } catch {
    return null;
  }
  const http = raw.indexOf(BLANK_LINE);
  if (http < 0) return null;
  const declared = /^Content-Length:\s*(\d+)/im.exec(raw.toString("latin1", 0, http));
  const start = http + 4;
  const end = declared ? Math.min(raw.length, start + Number(declared[1])) : raw.length;
  const split = raw.indexOf(BLANK_LINE, start);
  if (split < 0 || split > end) return null;
  const lines = raw.toString("latin1", start, split).split("\r\n");
  const status = /^HTTP\/[\d.]+\s+(\d{3})/.exec(lines[0]);
  if (!status) return null;
  const headers = new Headers();
  for (const line of lines.slice(1)) {
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    try {
      headers.append(line.slice(0, colon).trim(), line.slice(colon + 1).trim());
    } catch {
      continue; // a header no client would accept
    }
  }
  return { status: Number(status[1]), headers, body: raw.subarray(split + 4, end) };
}

function declaredDate(value: unknown, depth = 0): string {
  if (depth > 6 || value === null || typeof value !== "object") return "";
  if (Array.isArray(value)) {
    for (const v of value) {
      const d = declaredDate(v, depth + 1);
      if (d) return d;
    }
    return "";
  }
  const o = value as Record<string, unknown>;
  if (typeof o.datePublished === "string") return o.datePublished;
  return declaredDate(o["@graph"], depth + 1) || declaredDate(o.mainEntity, depth + 1);
}

const DATE_META = new Set([
  "article:published_time", "og:article:published_time", "datepublished", "date", "dc.date", "dc.date.issued",
  "dcterms.created", "dcterms.date", "pubdate", "publishdate", "publish-date", "parsely-pub-date", "sailthru.date",
  "citation_publication_date", "citation_date", "article.published", "published_time",
]);

/** The page's own declared title and publication date; empty strings when it declares none. */
export function pageMetadata(html: string): { title: string; published: string } {
  let title = "";
  let ogTitle = "";
  let metaDate = "";
  let linkedDate = "";
  let collecting: "" | "title" | "linked" = "";
  let linked = "";
  const parser = new Parser({
    onopentag(name, a) {
      if (name === "title" && !title) collecting = "title";
      else if (name === "script" && /ld\+json/i.test(a.type ?? "")) { collecting = "linked"; linked = ""; }
      else if (name === "meta") {
        const key = (a.property ?? a.name ?? a.itemprop ?? "").toLowerCase();
        if (!metaDate && DATE_META.has(key) && a.content) metaDate = a.content.trim();
        if (!ogTitle && key === "og:title" && a.content) ogTitle = a.content.trim();
      } else if (name === "time" && !metaDate && /datepublished/i.test(a.itemprop ?? "") && a.datetime) metaDate = a.datetime.trim();
    },
    ontext(t) {
      if (collecting === "title") title += t;
      else if (collecting === "linked") linked += t;
    },
    onclosetag(name) {
      if (name === "title" && collecting === "title") collecting = "";
      else if (name === "script" && collecting === "linked") {
        collecting = "";
        try {
          linkedDate ||= declaredDate(JSON.parse(linked));
        } catch {
          linkedDate ||= "";
        }
      }
    },
  });
  parser.write(html);
  parser.end();
  const tidy = (s: string) => s.replace(/\s+/g, " ").trim().slice(0, 300);
  const published = [linkedDate, metaDate].map(tidy).find((d) => /\b(?:19|20)\d\d\b|^\d{8}/.test(d)) ?? "";
  return { title: tidy(title) || tidy(ogTitle), published };
}

/** Reads an archived copy through the production source reader (same extraction, limits and charset rules). */
export async function readArchivedPage(url: string, gz: Buffer): Promise<ArchivedPage> {
  const archived = parseArchivedResponse(gz);
  if (!archived) return { ok: false, reason: "damaged_record" };
  const result = await fetchSourceText(url.replace(/^http:/i, "https:"), {
    // The archive already holds the bytes, so the scheme only has to satisfy the reader's address guard.
    fetchImpl: async () => ({
      status: archived.status,
      headers: archived.headers,
      body: new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(new Uint8Array(archived.body));
          c.close();
        },
      }),
    }),
  });
  if (!result.ok) return result;
  return { ok: true, text: result.text, ...pageMetadata(archived.body.toString("utf8")) };
}
