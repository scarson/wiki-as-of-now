// ABOUTME: Tests the Brave search client — query → ranked REAL URLs, key in header, transport failure → ProviderUnavailableError.
// ABOUTME: Injected fetch fake (no live Brave call); asserts only url is retained (Brave title/snippet dropped per ToS §3.2).
import { describe, it, expect, vi } from "vitest";
import { BraveSearchProvider } from "../../src/research/brave-search";
import { MODEL_CONFIG } from "../../src/research/model-config";
import { ProviderUnavailableError } from "../../src/research/provider";

const braveBody = JSON.stringify({
  web: { results: [{ url: "https://defense.gov/a", title: "T" }, { url: "https://gao.gov/b", title: "U" }] },
});
const okResponse = () => ({ ok: true, status: 200, json: async () => JSON.parse(braveBody) });

describe("BraveSearchProvider", () => {
  it("sends the API key in the X-Subscription-Token header and the query in the q param", async () => {
    const fetchFn = vi.fn(async (_url: string, _init: { headers: Record<string, string> }) => okResponse());
    const p = new BraveSearchProvider("test-key", fetchFn as never);
    await p.search("Zumwalt 2016");
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toContain("q=Zumwalt+2016");
    expect((init as { headers: Record<string, string> }).headers["X-Subscription-Token"]).toBe("test-key");
  });
  it("maps Brave results to SearchHits carrying ONLY the url (drops title/description per ToS)", async () => {
    const p = new BraveSearchProvider("k", (async () => okResponse()) as never);
    expect(await p.search("q")).toEqual([{ url: "https://defense.gov/a" }, { url: "https://gao.gov/b" }]);
  });
  it("invokes the default fetch with the global receiver, never the provider instance (workerd rejects a re-receivered global fetch with TypeError: Illegal invocation; node fetch is receiver-insensitive, so this pins the receiver contract)", async () => {
    const original = globalThis.fetch;
    const receivers: unknown[] = [];
    globalThis.fetch = function (this: unknown) {
      receivers.push(this);
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ web: { results: [] } }) });
    } as never;
    try {
      const p = new BraveSearchProvider("k"); // default fetchFn — no injection
      await p.search("q");
    } finally {
      globalThis.fetch = original;
    }
    expect(receivers).toHaveLength(1);
    expect(receivers[0] === undefined || receivers[0] === globalThis).toBe(true);
  });
  it("throws ProviderUnavailableError on a non-ok HTTP status and warns the status code only (G13)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchFn = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) }));
    const p = new BraveSearchProvider("k", fetchFn as never);
    await expect(p.search("q")).rejects.toBeInstanceOf(ProviderUnavailableError);
    expect(warn).toHaveBeenCalledWith("research.search.failed", { status: 429 });
    warn.mockRestore();
  });
  it("throws ProviderUnavailableError when fetch rejects (transport failure) and warns the error class name only (G13)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchFn = vi.fn(async () => { throw new TypeError("Illegal invocation"); });
    const p = new BraveSearchProvider("k", fetchFn as never);
    await expect(p.search("q")).rejects.toBeInstanceOf(ProviderUnavailableError);
    expect(warn).toHaveBeenCalledWith("research.search.failed", { status: "transport", reason: "TypeError" });
    warn.mockRestore();
  });
  it("returns [] when Brave returns a body with no web.results", async () => {
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    const p = new BraveSearchProvider("k", fetchFn as never);
    expect(await p.search("q")).toEqual([]);
  });
  it.for([false, 1, "bad", [], { web: null }, { web: { results: {} } }, { web: { results: [null] } },
    { web: { results: [{}, { url: 1 }, { url: " " }] } }])(
    "reports an unusable response as unavailable (%j)", async (body) => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      try {
        const p = new BraveSearchProvider("k", async () => ({ ok: true, status: 200, json: async () => body }));
        await expect(p.search("q")).rejects.toBeInstanceOf(ProviderUnavailableError);
        expect(warn.mock.calls).toEqual([["research.search.failed", { status: "invalid_body" }]]);
      } finally {
        warn.mockRestore();
      }
    },
  );
  it("drops results with a missing or empty url (keeps only the valid url)", async () => {
    const body = { web: { results: [{ url: "https://a.gov/x" }, { title: "no url" }, { url: "" }] } };
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200, json: async () => body }));
    const p = new BraveSearchProvider("k", fetchFn as never);
    expect(await p.search("q")).toEqual([{ url: "https://a.gov/x" }]);
  });
  it("throws ProviderUnavailableError when a 200 body is not a JSON object, and warns codes only (G13)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const notJson = async () => { throw new SyntaxError("Unexpected token '<', \"<html>\" is not valid JSON"); };
    for (const json of [notJson, async () => null]) {
      const p = new BraveSearchProvider("k", (async () => ({ ok: true, status: 200, json })) as never);
      await expect(p.search("q")).rejects.toBeInstanceOf(ProviderUnavailableError);
    }
    expect(warn.mock.calls).toEqual([
      ["research.search.failed", { status: "invalid_body" }],
      ["research.search.failed", { status: "invalid_body" }],
    ]);
    warn.mockRestore();
  });
  it("gives up on a search that never answers, whether it hangs before or during the body", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const hang = (signal: AbortSignal) =>
        new Promise<never>((_res, rej) => { signal.addEventListener("abort", () => rej(new Error("aborted"))); });
      const beforeHeaders = (_url: string, init: { signal: AbortSignal }) => hang(init.signal);
      const duringBody = async (_url: string, init: { signal: AbortSignal }) =>
        ({ ok: true, status: 200, json: () => hang(init.signal) });
      for (const fetchFn of [beforeHeaders, duringBody]) {
        const outcome = expect(new BraveSearchProvider("k", fetchFn as never).search("q"))
          .rejects.toBeInstanceOf(ProviderUnavailableError);
        await vi.advanceTimersByTimeAsync(MODEL_CONFIG.searchTimeoutMs);
        await outcome;
      }
      expect(warn).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
      warn.mockRestore();
    }
  });
});
