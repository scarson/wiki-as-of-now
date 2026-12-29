// ABOUTME: Workers-pool test — routes that append audit rows refuse a POST sent from another site.
// ABOUTME: A page elsewhere must not be able to write feedback, reports or source opens in a visitor's name.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { d1Executor } from "../../src/db/client";
import { makeAuditLog } from "../../src/db/audit-log";
import { ABUSE_CATEGORIES } from "../../src/abuse/report";
import { testEnv } from "./test-env";

vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({ env: { DB: testEnv.DB } }),
}));
const feedback = await import("../../src/app/api/feedback/route");
const abuseReport = await import("../../src/app/api/abuse-report/route");
const sourcesOpen = await import("../../src/app/api/sources/open/route");

const auditRows = async () => (await makeAuditLog(d1Executor(testEnv.DB)).read()).length;

describe("audit-writing routes and the Origin header", () => {
  beforeEach(async () => {
    await testEnv.DB.exec("DELETE FROM audit_log");
  });

  it.each([
    ["/api/feedback", feedback.POST, { outcome: "no_edit" }],
    ["/api/abuse-report", abuseReport.POST, { category: ABUSE_CATEGORIES[0] }],
    ["/api/sources/open", sourcesOpen.POST, { claimKey: "c".repeat(64), url: "https://a.gov/x", sourceRevisionId: 7 }],
  ])("%s refuses another origin and writes nothing, and accepts its own", async (path, post, body) => {
    const send = (origin: string) =>
      post(new Request(`https://x${path}`, { method: "POST", headers: { origin }, body: JSON.stringify(body) }));
    expect((await send("https://evil.example")).status).toBe(403);
    expect(await auditRows()).toBe(0);
    expect((await send("https://x")).status).toBe(200);
    expect(await auditRows()).toBe(1);
  });
});
