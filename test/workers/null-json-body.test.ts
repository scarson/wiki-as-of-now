// ABOUTME: Workers-pool test — routes that read fields off a JSON body answer 400 when that body is `null`.
// ABOUTME: `null` is valid JSON, so it passes the parse guard and reaches the field checks.
import { describe, it, expect, vi } from "vitest";
import { testEnv } from "./test-env";

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({ env: { DB: testEnv.DB } }),
}));
const feedback = await import("../../src/app/api/feedback/route");
const abuseReport = await import("../../src/app/api/abuse-report/route");
const sourcesOpen = await import("../../src/app/api/sources/open/route");

describe("a JSON body of null", () => {
  it.each([
    ["/api/feedback", feedback.POST],
    ["/api/abuse-report", abuseReport.POST],
    ["/api/sources/open", sourcesOpen.POST],
  ])("%s answers 400 with an error message", async (path, post) => {
    const res = await post(new Request(`https://x${path}`, { method: "POST", body: "null" }));
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: string }).error).toBeTruthy();
  });
});
