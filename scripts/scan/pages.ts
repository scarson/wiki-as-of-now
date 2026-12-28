// ABOUTME: Streams article pages (namespace 0, redirects skipped) out of a decompressed MediaWiki XML dump.
// ABOUTME: String-search based, so memory stays bounded by the largest single page.
import type { Readable } from "node:stream";

export interface DumpPage {
  id: number;
  title: string;
  revisionId: number;
  timestamp: string;
  wikitext: string;
}

const xml = (s: string) =>
  s.includes("&") ? s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, "&") : s;

const between = (s: string, a: string, b: string, from = 0): string => {
  const i = s.indexOf(a, from);
  if (i < 0) return "";
  const j = s.indexOf(b, i + a.length);
  return j < 0 ? "" : s.slice(i + a.length, j);
};

export async function* dumpPages(input: Readable): AsyncGenerator<DumpPage> {
  input.setEncoding("utf8");
  let buf = "";
  for await (const chunk of input as AsyncIterable<string>) {
    const searchFrom = Math.max(0, buf.length - 7);
    buf += chunk;
    let end = buf.indexOf("</page>", searchFrom);
    if (end < 0) continue;
    let from = 0;
    while (end >= 0) {
      const start = buf.indexOf("<page>", from);
      if (start >= 0 && start < end) {
        const page = buf.slice(start, end);
        if (page.includes("<ns>0</ns>") && !page.slice(0, 1500).includes("<redirect ")) {
          const revision = page.indexOf("<revision>");
          const textAt = page.indexOf("<text", revision);
          const open = page.indexOf(">", textAt);
          const close = page.lastIndexOf("</text>");
          if (textAt > 0 && close > open) {
            yield {
              id: Number(between(page, "<id>", "</id>")),
              title: xml(between(page, "<title>", "</title>")),
              revisionId: Number(between(page, "<id>", "</id>", revision)),
              timestamp: between(page, "<timestamp>", "</timestamp>", revision),
              wikitext: xml(page.slice(open + 1, close)),
            };
          }
        }
      }
      from = end + 7;
      end = buf.indexOf("</page>", from);
    }
    buf = buf.slice(from);
  }
}
