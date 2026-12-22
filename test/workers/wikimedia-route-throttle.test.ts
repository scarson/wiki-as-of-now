// ABOUTME: Workers-pool tests that every anonymous route reaching Wikimedia shares the capture rate limit.
// ABOUTME: Each route is driven directly, because a guard on one entrance says nothing about the others.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { testEnv } from "./test-env";

let keys: string[];
let allowed: number;
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({
    env: {
      DB: testEnv.DB,
      CAPTURE_RATE_LIMITER: {
        async limit({ key }: { key: string }) {
          keys.push(key);
          return { success: keys.length <= allowed };
        },
      },
    },
  }),
}));

type Post = (request: Request) => Promise<Response>;
const capture = (await import("../../src/app/api/queue/capture/route")).POST as Post;
const lookup = (await import("../../src/app/api/articles/lookup/route")).POST as Post;
const easyWin = (await import("../../src/app/api/easy-win/route")).POST as Post;

const IP = "203.0.113.9";
// Capture and lookup stop at the 400 parse guard, and the lane has no recorded pages, so nothing is fetched.
const req = (headers: Record<string, string> = {}) =>
  new Request("https://x/api", { method: "POST", headers: { "cf-connecting-ip": IP, ...headers }, body: "not json" });

beforeEach(() => {
  keys = [];
  allowed = 1;
});

describe.each([
  ["/api/queue/capture", capture, 400],
  ["/api/articles/lookup", lookup, 400],
  ["/api/easy-win", easyWin, 200],
] as const)("POST %s", (_path, post, statusWhenAllowed) => {
  it("charges the caller's address and refuses with 429 once the budget is spent", async () => {
    expect((await post(req())).status).toBe(statusWhenAllowed);
    const refused = await post(req());
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    expect(keys).toEqual([IP, IP]);
  });

  it("refuses a cross-origin request without charging the visitor's budget", async () => {
    expect((await post(req({ origin: "https://evil.example" }))).status).toBe(403);
    expect(keys).toEqual([]);
  });
});
