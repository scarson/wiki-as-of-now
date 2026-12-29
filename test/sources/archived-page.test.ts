// ABOUTME: Tests for reading an archived web record into quotable page text and page metadata.
// ABOUTME: Quote matching on the result goes through the production verbatim check.
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { evaluateQuote } from "../../src/research/verbatim-check";
import type { UntrustedSourceText } from "../../src/research/source-fetch";
import { parseArchivedResponse, readArchivedPage } from "../../src/sources/archived-page";

const record = (headers: string, body: string | Buffer) => {
  const http = Buffer.concat([Buffer.from(`HTTP/1.1 200 OK\r\n${headers}\r\n\r\n`), Buffer.from(body)]);
  return gzipSync(Buffer.concat([
    Buffer.from(`WARC/1.0\r\nWARC-Type: response\r\nWARC-Target-URI: http://a.com/x\r\nContent-Length: ${http.length}\r\n\r\n`),
    http, Buffer.from("\r\n\r\n"),
  ]));
};
const html = `<html><head><title>Bridge &amp; road</title><meta property="article:published_time" content="2019-05-03T08:00:00Z"></head>
<body><p>The bridge <b>opened</b> on 3 May 2019.</p></body></html>`;

describe("archived pages", () => {
  it("splits the archived response into status, headers and body", () => {
    const r = parseArchivedResponse(record("Content-Type: text/html; charset=utf-8\r\nX-A: b", html));
    expect(r?.status).toBe(200);
    expect(r?.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(r?.body.toString()).toBe(html);
  });
  it("yields text the production verbatim check accepts, for http addresses too", async () => {
    const p = await readArchivedPage("http://a.com/x", record("Content-Type: text/html", html));
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(evaluateQuote(p.text as UntrustedSourceText, "The bridge opened on 3 May 2019.")).toBe("matched");
    expect(p.title).toBe("Bridge & road");
    expect(p.published).toBe("2019-05-03T08:00:00Z");
  });
  it("reads a publication date from linked-data blocks and ignores malformed ones", async () => {
    const page = `<html><head><title>T</title><script type="application/ld+json">{bad</script>
<script type="application/ld+json">{"@graph":[{"@type":"NewsArticle","datePublished":"2020-01-02"}]}</script></head><body>Body text</body></html>`;
    const p = await readArchivedPage("https://a.com/x", record("Content-Type: text/html", page));
    expect(p.ok && p.published).toBe("2020-01-02");
  });
  it("leaves the date empty when the page declares none", async () => {
    const p = await readArchivedPage("https://a.com/x", record("Content-Type: text/html", "<p>Seen in 2019</p>"));
    expect(p.ok && p.published).toBe("");
  });
  it("reports damaged records as failures", async () => {
    expect(await readArchivedPage("https://a.com/x", Buffer.from("junk"))).toEqual({ ok: false, reason: "damaged_record" });
  });
});
