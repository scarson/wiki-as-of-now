// ABOUTME: Tests the Wikimedia client's batching, back-off, caching and revision sampling with a scripted transport.
// ABOUTME: The transport stands in for the network only; response parsing and retry logic are the real code.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { MediaWiki, sampleRevisions } from "../../record/wiki/mediawiki";

const dir = () => mkdtempSync(join(tmpdir(), "mw-"));
const page = (revs: object[], more?: object) => Response.json({ query: { pages: [{ revisions: revs }] }, ...(more && { continue: more }) });

describe("MediaWiki", () => {
  it("follows continuation and returns oldest first", async () => {
    const replies = [page([{ revid: 3, timestamp: "2020-01-01T00:00:00Z" }], { rvcontinue: "x" }), page([{ revid: 1, timestamp: "2010-01-01T00:00:00Z" }])];
    const wiki = new MediaWiki(dir(), async () => replies.shift()!);
    expect((await wiki.list("A")).map(r => r.id)).toEqual([1, 3]);
  });
  it("waits as told on lag, then caches the answer", async () => {
    const waits: number[] = [];
    const replies = [new Response("{}", { status: 429, headers: { "retry-after": "7" } }), Response.json({ error: { code: "maxlag" } }), page([])];
    const wiki = new MediaWiki(dir(), async () => replies.shift()!, async ms => void waits.push(ms));
    await wiki.list("A");
    await wiki.list("A");
    expect(waits).toEqual([7000, 2000]);
    expect(wiki.requests).toBe(3);
  });
  it("reads many articles at once and follows redirects back to the asked title", async () => {
    const reply = { query: { redirects: [{ from: "Old", to: "New" }], pages: [{ title: "New", revisions: [{ revid: 5, timestamp: "2020-01-01T00:00:00Z", slots: { main: { content: "x" } } }] }, { title: "Gone", missing: true }] } };
    const wiki = new MediaWiki(dir(), async () => Response.json(reply));
    const got = await wiki.newest(["Old", "Gone"]);
    expect([...got.keys()]).toEqual(["Old"]);
    expect(got.get("Old")?.id).toBe(5);
  });
  it("does not retry a refused request", async () => {
    const wiki = new MediaWiki(dir(), async () => new Response("no", { status: 403 }));
    await expect(wiki.list("A")).rejects.toThrow("HTTP 403");
    expect(wiki.requests).toBe(1);
  });
});

describe("sampleRevisions", () => {
  const all = Array.from({ length: 48 }, (_, i) => ({ id: i, timestamp: `${2010 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}-15T00:00:00Z` }));
  it("keeps the first of each quarter up to the opening", () => {
    expect(sampleRevisions(all, "2010-12").map(r => r.id)).toEqual([0, 3, 6, 9]);
  });
  it("keeps both ends when thinned", () => {
    const few = sampleRevisions(all, null, 5);
    expect([few.length, few[0].id, few[4].id]).toEqual([5, 0, 45]);
  });
});
