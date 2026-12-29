// ABOUTME: Tests for the Wikimedia Action-API article fetch (src/ingest/wikimedia.ts).
// ABOUTME: Uses an injected fetchFn — asserts request shape (G14) and typed error handling; no live network.
import { describe, it, expect } from "vitest";
import {
  fetchArticle,
  DEFAULT_USER_AGENT,
  ArticleNotFoundError,
  WikimediaUnavailableError,
  WikimediaResponseError,
  type FetchLike,
} from "../../src/ingest/wikimedia";

/** Builds a fetchFn returning the given JSON body, recording the request it received. */
function stubFetch(
  body: unknown,
  opts: { ok?: boolean; status?: number; throwJson?: boolean } = {}
): { fetchFn: FetchLike; calls: { url: string; headers?: Record<string, string> }[] } {
  const calls: { url: string; headers?: Record<string, string> }[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, headers: init?.headers });
    return {
      ok: opts.ok ?? true,
      status: opts.status ?? 200,
      json: async () => {
        if (opts.throwJson) throw new SyntaxError("Unexpected token < in JSON");
        return body;
      },
    };
  };
  return { fetchFn, calls };
}

const okBody = (overrides: Record<string, unknown> = {}) => ({
  query: {
    pages: [
      {
        pageid: 60758751,
        ns: 0,
        title: "Artemis program",
        revisions: [
          {
            revid: 1357951754,
            parentid: 1357945752,
            timestamp: "2024-01-01T00:00:00Z",
            slots: { main: { contentmodel: "wikitext", content: "Lead.\n\n== History ==\nThe rover will launch in 2017." } },
          },
        ],
        ...overrides,
      },
    ],
  },
});

// Combined-metadata envelope: adds ns, revision timestamp, and clcategories-filtered categories.
const okMetaBody = (over: Record<string, unknown> = {}) => ({
  query: { pages: [{
    pageid: 30034, ns: 0, title: "Tim Berners-Lee",
    revisions: [{ revid: 999, parentid: 1, timestamp: "2020-01-01T00:00:00Z",
                  slots: { main: { content: "Lead. [[Category:Living people]]" } } }],
    categories: [{ ns: 14, title: "Category:Living people" }], // clcategories match present
    ...over,
  }] },
});

describe("fetchArticle", () => {
  it("requests the Action API with the documented params and a descriptive User-Agent", async () => {
    const { fetchFn, calls } = stubFetch(okBody());
    await fetchArticle("Artemis program", { fetchFn });

    expect(calls).toHaveLength(1);
    const url = new URL(calls[0].url);
    expect(url.origin + url.pathname).toBe("https://en.wikipedia.org/w/api.php");
    const p = url.searchParams;
    expect(p.get("action")).toBe("query");
    expect(p.get("prop")).toBe("revisions|categories|info");
    expect(p.get("rvprop")).toBe("content|ids|timestamp");
    expect(p.get("rvslots")).toBe("main");
    expect(p.get("titles")).toBe("Artemis program");
    expect(p.get("format")).toBe("json");
    expect(p.get("formatversion")).toBe("2");
    expect(p.get("maxlag")).toBe("5");
    expect(p.get("redirects")).toBe("1");
    expect(calls[0].headers?.["User-Agent"]).toBe(DEFAULT_USER_AGENT);
  });

  it("maps the response to a FetchedArticle (using the normalized page title)", async () => {
    const { fetchFn } = stubFetch(okBody());
    const article = await fetchArticle("artemis_program", { fetchFn });
    expect(article).toEqual({
      pageId: 60758751,
      title: "Artemis program",
      revisionId: 1357951754,
      namespace: 0,
      revisionTimestamp: "2024-01-01T00:00:00Z",
      blpProbe: "absent",
      wikitext: "Lead.\n\n== History ==\nThe rover will launch in 2017.",
      fetchedAt: expect.any(String),
    });
  });

  it("requests the combined metadata call with a canonical clcategories BLP probe", async () => {
    const { fetchFn, calls } = stubFetch(okMetaBody());
    await fetchArticle("Tim Berners-Lee", { fetchFn });
    const p = new URL(calls[0].url).searchParams;
    expect(p.get("prop")).toBe("revisions|categories|info");
    expect(p.get("rvprop")).toBe("content|ids|timestamp");
    expect(p.get("clcategories")).toContain("Category:Living people");
  });

  it("maps namespace, revisionTimestamp, blpProbe=present, and a fetchedAt", async () => {
    const { fetchFn } = stubFetch(okMetaBody());
    const a = await fetchArticle("Tim Berners-Lee", { fetchFn });
    expect(a.namespace).toBe(0);
    expect(a.revisionTimestamp).toBe("2020-01-01T00:00:00Z");
    expect(a.blpProbe).toBe("present");
    expect(typeof a.fetchedAt).toBe("string");
  });

  it("blpProbe=absent when the page has no clcategories matches", async () => {
    const { fetchFn } = stubFetch(okMetaBody({ categories: undefined }));
    expect((await fetchArticle("X", { fetchFn })).blpProbe).toBe("absent");
  });

  it("blpProbe=unknown when the response carries a clcategories warning (indeterminate)", async () => {
    const body = { ...okMetaBody({ categories: undefined }), warnings: { categories: { "*": "too many values" } } };
    const { fetchFn } = stubFetch(body);
    expect((await fetchArticle("X", { fetchFn })).blpProbe).toBe("unknown");
  });

  it("allows overriding the User-Agent", async () => {
    const { fetchFn, calls } = stubFetch(okBody());
    await fetchArticle("Artemis program", { fetchFn, userAgent: "Custom/1.0 (+https://example.org)" });
    expect(calls[0].headers?.["User-Agent"]).toBe("Custom/1.0 (+https://example.org)");
  });

  it("throws ArticleNotFoundError for a missing page", async () => {
    const { fetchFn } = stubFetch({ query: { pages: [{ ns: 0, title: "Nope", missing: true }] } });
    await expect(fetchArticle("Nope", { fetchFn })).rejects.toBeInstanceOf(ArticleNotFoundError);
  });

  it("throws ArticleNotFoundError for an invalid title", async () => {
    const { fetchFn } = stubFetch({ query: { pages: [{ title: "_", invalid: true, invalidreason: "bad" }] } });
    await expect(fetchArticle("_", { fetchFn })).rejects.toBeInstanceOf(ArticleNotFoundError);
  });

  it("throws WikimediaUnavailableError on maxlag (503 + maxlag error body)", async () => {
    const { fetchFn } = stubFetch(
      { error: { code: "maxlag", info: "Waiting for a database server", lag: 7 } },
      { ok: false, status: 503 }
    );
    await expect(fetchArticle("Artemis program", { fetchFn })).rejects.toBeInstanceOf(WikimediaUnavailableError);
  });

  it("throws WikimediaResponseError on a malformed (non-JSON) body", async () => {
    const { fetchFn } = stubFetch(null, { throwJson: true });
    await expect(fetchArticle("Artemis program", { fetchFn })).rejects.toBeInstanceOf(WikimediaResponseError);
  });

  it("classifies a JSON null response by HTTP status without breaking the lane", async () => {
    for (const status of [200, 429]) {
      const { fetchFn } = stubFetch(null, { ok: status === 200, status });
      await expect(fetchArticle("Anything", { fetchFn })).rejects.toBeInstanceOf(
        status === 429 ? WikimediaUnavailableError : WikimediaResponseError
      );
    }
  });

  it("throws WikimediaResponseError when the revision carries no content", async () => {
    const { fetchFn } = stubFetch(okBody({ revisions: [{ revid: 1, parentid: 0, slots: { main: {} } }] }));
    await expect(fetchArticle("Artemis program", { fetchFn })).rejects.toBeInstanceOf(WikimediaResponseError);
  });

  it("rejects an empty title without calling fetch", async () => {
    const { fetchFn, calls } = stubFetch(okBody());
    await expect(fetchArticle("   ", { fetchFn })).rejects.toThrow(/title/i);
    expect(calls).toHaveLength(0);
  });

  // Gap 1 — line 183: 503 + unreadable body → WikimediaUnavailableError (mentioning "unreadable body")
  it("throws WikimediaUnavailableError on 503 with an unreadable (non-JSON) body", async () => {
    const { fetchFn } = stubFetch(null, { ok: false, status: 503, throwJson: true });
    const err = await fetchArticle("Artemis program", { fetchFn }).catch(e => e);
    expect(err).toBeInstanceOf(WikimediaUnavailableError);
    expect(err.message).toMatch(/unreadable body/i);
  });

  // Gap 1 — line 200: !res.ok + 503 but body parsed as JSON without an error/maxlag key
  it("throws WikimediaUnavailableError on 503 whose JSON body carries no error key", async () => {
    // Body parses fine but res.ok is false and status is 503; body.error is absent so the
    // maxlag branch is skipped and the !res.ok / 503 branch (line 200) fires.
    const { fetchFn } = stubFetch({ query: { pages: [] } }, { ok: false, status: 503 });
    const err = await fetchArticle("Artemis program", { fetchFn }).catch(e => e);
    expect(err).toBeInstanceOf(WikimediaUnavailableError);
  });

  // Gap 1 — line 205: body.query.pages is empty / absent → WikimediaResponseError ("no pages")
  it("throws WikimediaResponseError when query.pages is an empty array", async () => {
    // Distinct from the page.missing / page.invalid case: no page object at all.
    const { fetchFn } = stubFetch({ query: { pages: [] } });
    const err = await fetchArticle("Artemis program", { fetchFn }).catch(e => e);
    expect(err).toBeInstanceOf(WikimediaResponseError);
    expect(err.message).toMatch(/no pages/i);
  });

  it("throws WikimediaResponseError when query.pages is absent", async () => {
    const { fetchFn } = stubFetch({ query: {} });
    const err = await fetchArticle("Artemis program", { fetchFn }).catch(e => e);
    expect(err).toBeInstanceOf(WikimediaResponseError);
    expect(err.message).toMatch(/no pages/i);
  });

  // Gap 1: !res.ok with a status a retry will not cure (e.g. 403) whose JSON body carries no
  // error key → WikimediaResponseError mentioning the HTTP status code.
  it("throws WikimediaResponseError on a non-retryable non-ok response (e.g. 403) with no error body", async () => {
    const { fetchFn } = stubFetch({ query: { pages: [] } }, { ok: false, status: 403 });
    const err = await fetchArticle("Artemis program", { fetchFn }).catch(e => e);
    expect(err).toBeInstanceOf(WikimediaResponseError);
    expect(err.message).toMatch(/403/);
  });

  it.each([429, 500, 502])("throws the retryable WikimediaUnavailableError on %d, with a JSON or an HTML body", async (status) => {
    // Wikimedia's edge rate-limits per client address and answers 429 with an HTML page.
    const json = stubFetch({}, { ok: false, status });
    await expect(fetchArticle("Anything", { fetchFn: json.fetchFn })).rejects.toBeInstanceOf(WikimediaUnavailableError);
    const html = stubFetch(null, { ok: false, status, throwJson: true });
    await expect(fetchArticle("Anything", { fetchFn: html.fetchFn })).rejects.toBeInstanceOf(WikimediaUnavailableError);
  });

  it("treats 429 and 503 as retryable when the body carries an API error too", async () => {
    for (const status of [429, 503]) {
      const { fetchFn } = stubFetch({ error: { code: "ratelimited", info: "slow down" } }, { ok: false, status });
      await expect(fetchArticle("Anything", { fetchFn })).rejects.toBeInstanceOf(WikimediaUnavailableError);
    }
  });

  it("throws the retryable WikimediaUnavailableError when the connection drops while the body is read", async () => {
    const fetchFn = async () => ({ ok: true, status: 200, json: async () => { throw new TypeError("terminated"); } });
    await expect(fetchArticle("Anything", { fetchFn })).rejects.toBeInstanceOf(WikimediaUnavailableError);
  });

  it("throws the retryable WikimediaUnavailableError when the request itself fails", async () => {
    const fetchFn = async () => { throw new TypeError("fetch failed"); };
    await expect(fetchArticle("Anything", { fetchFn })).rejects.toBeInstanceOf(WikimediaUnavailableError);
  });

  // Additional coverage — maxlag error with no `info` field: `body.error.info ?? ""` branch.
  it("throws WikimediaUnavailableError on maxlag with no info field (info ?? '' branch)", async () => {
    const { fetchFn } = stubFetch(
      { error: { code: "maxlag", lag: 7 } }, // no `info` key
      { ok: false, status: 503 }
    );
    const err = await fetchArticle("Artemis program", { fetchFn }).catch(e => e);
    expect(err).toBeInstanceOf(WikimediaUnavailableError);
    expect(err.message).toMatch(/maxlag/i);
  });

  // Additional coverage — API error with no `code` field: `body.error.code ?? "unknown"` branch.
  it("throws WikimediaResponseError on an API error with no code field (code ?? 'unknown' branch)", async () => {
    const { fetchFn } = stubFetch(
      { error: { info: "something went wrong" } } // no `code` key
    );
    const err = await fetchArticle("Artemis program", { fetchFn }).catch(e => e);
    expect(err).toBeInstanceOf(WikimediaResponseError);
    expect(err.message).toMatch(/unknown/);
  });
});
