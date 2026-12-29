// ABOUTME: Workers-pool test for POST /api/queue/capture target validation — another language's URL is refused before any fetch.
// ABOUTME: The server is the authority; the capture form's pre-validation only saves a round trip.
import { describe, it, expect, vi, afterEach } from "vitest";
import { testEnv } from "./test-env";

vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env: { DB: testEnv.DB } }) }));
const { POST } = await import("../../src/app/api/queue/capture/route");

afterEach(() => vi.unstubAllGlobals());

describe("POST /api/queue/capture — target validation", () => {
  it("refuses a non-English Wikipedia URL with the reason, without contacting Wikimedia", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    const res = await POST(
      new Request("https://x/api/queue/capture", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ target: "https://de.wikipedia.org/wiki/Berlin" }),
      }),
    );
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toMatch(/only English Wikipedia/i);
    expect(upstream).not.toHaveBeenCalled();
  });
});
