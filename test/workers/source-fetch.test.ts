// ABOUTME: Workers-pool tests — proves fetchSourceText against workerd's REAL fetch, not a hand-built response.
// ABOUTME: Redirect and null-body behaviour are platform semantics a faked FetchImpl cannot reveal.
import { describe, it, expect } from "vitest";
import { fetchSourceText, type FetchImpl } from "../../src/research/source-fetch";

// The same receiver-neutral wiring workers/research/index.ts uses. Outbound requests are answered by
// upstreamFixture in vitest.workers.config.mts.
const fetchImpl = ((input, init) => fetch(input, init)) as FetchImpl;

describe("fetchSourceText on workerd's fetch", () => {
  it("reads a page that answers directly", async () => {
    const r = await fetchSourceText("https://source.example.com/page", { fetchImpl });
    expect(r).toEqual({ ok: true, text: expect.stringContaining("The bridge opened in 2021.") });
  });

  it("rejects a redirecting URL and never returns the redirect target's text", async () => {
    const r = await fetchSourceText("https://source.example.com/moved", { fetchImpl });
    expect(r).toEqual({ ok: false, reason: "redirect_not_allowed" });
  });

  it("returns a typed failure for a response that has no body", async () => {
    const r = await fetchSourceText("https://source.example.com/no-content", { fetchImpl });
    expect(r).toEqual({ ok: false, reason: "empty_after_extraction" });
  });
});
