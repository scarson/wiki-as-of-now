// ABOUTME: Workers-pool tests — every anonymous route that fans out to Wikimedia carries the capture route's abuse brake.
// ABOUTME: Our wiring only (gate order, keys, 429 shaping, what a refusal spares); Cloudflare owns the counters.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { d1Executor } from "../../src/db/client";
import { saveSeedList } from "../../src/db/seed-lists";
import { testEnv } from "./test-env";

let mockEnv: Record<string, unknown>;
vi.mock("@opennextjs/cloudflare", () => ({
  getCloudflareContext: () => ({ env: mockEnv }),
}));
const lookup = await import("../../src/app/api/articles/lookup/route");
const capture = await import("../../src/app/api/queue/capture/route");
const easyWin = await import("../../src/app/api/easy-win/route");
const seedLists = await import("../../src/app/api/seed-lists/[topic]/route");

const IP = "203.0.113.9";

/** Fake of the Workers Rate Limiting binding: a fixed budget per key, recording every key charged. */
function fakeRateLimiter(limit: number) {
  const keys: string[] = [];
  return {
    keys,
    async limit({ key }: { key: string }): Promise<{ success: boolean }> {
      keys.push(key);
      return { success: keys.filter((k) => k === key).length <= limit };
    },
  };
}

function post(path: string, body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`https://x${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": IP, ...headers },
    body: JSON.stringify(body),
  });
}

const articleEnvelope = {
  query: {
    pages: [
      {
        pageid: 7,
        ns: 0,
        title: "Alpha",
        revisions: [{ revid: 70, timestamp: "2020-01-01T00:00:00Z", slots: { main: { content: "Plain text." } } }],
      },
    ],
  },
};

let limiter: ReturnType<typeof fakeRateLimiter>;
let upstream: ReturnType<typeof vi.fn>;
beforeEach(() => {
  limiter = fakeRateLimiter(2);
  mockEnv = { DB: testEnv.DB, CAPTURE_RATE_LIMITER: limiter };
  upstream = vi.fn(async () => Response.json(articleEnvelope));
  vi.stubGlobal("fetch", upstream);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("POST /api/articles/lookup", () => {
  const send = (headers?: Record<string, string>) => lookup.POST(post("/api/articles/lookup", { title: "Alpha" }, headers));

  it("refuses with 429 + Retry-After once the budget is spent, without reaching Wikimedia", async () => {
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    const refused = await send();
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    expect(await refused.json()).toEqual({ error: "Too many lookup requests from this address — try again shortly" });
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("shares one budget with capture, so neither route is a way around the other", async () => {
    await send();
    expect((await capture.POST(post("/api/queue/capture", { target: "Alpha" }))).status).toBe(200);
    expect((await send()).status).toBe(429);
    expect((await capture.POST(post("/api/queue/capture", { target: "Alpha" }))).status).toBe(429);
    expect(limiter.keys).toEqual([IP, IP, IP, IP]);
  });

  it("refuses a cross-origin POST before charging the budget or reaching Wikimedia", async () => {
    expect((await send({ origin: "https://evil.example" })).status).toBe(403);
    expect(limiter.keys).toEqual([]);
    expect(upstream).not.toHaveBeenCalled();
    expect((await send({ origin: "https://x" })).status).toBe(200);
  });

  it("charges malformed requests too, and fails open without the binding", async () => {
    expect((await lookup.POST(post("/api/articles/lookup", { title: "" }))).status).toBe(400);
    expect(limiter.keys).toEqual([IP]);
    delete mockEnv.CAPTURE_RATE_LIMITER;
    for (let i = 0; i < 4; i++) expect((await send()).status).toBe(200);
  });
});

describe("POST /api/easy-win", () => {
  const send = (headers?: Record<string, string>) => easyWin.POST(post("/api/easy-win", {}, headers));

  it("refuses with 429 once its own budget is spent, leaving the capture budget alone", async () => {
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    const refused = await send();
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    expect(await refused.json()).toEqual({ error: "Too many lane requests from this address — try again shortly" });
    expect(new Set(limiter.keys)).toEqual(new Set([`easy-win:${IP}`]));
  });

  it("refuses a cross-origin POST before charging the budget", async () => {
    expect((await send({ origin: "https://evil.example" })).status).toBe(403);
    expect(limiter.keys).toEqual([]);
  });
});

describe("GET /api/seed-lists/[topic]", () => {
  const read = (topic: string) =>
    seedLists.GET(new Request(`https://x/api/seed-lists/${topic}`, { headers: { "cf-connecting-ip": IP } }), {
      params: Promise.resolve({ topic }),
    });
  const store = (topic: string, refreshedAt: string) =>
    saveSeedList(
      d1Executor(testEnv.DB),
      { topic, title: "Stored", refreshedAt, windowStart: "2026-05-13", windowEnd: "2026-06-11", entryCount: 1 },
      [{ topic, rank: 1, pageId: 1, articleTitle: "Stored article", pageviewCount: 5 }]
    );

  it("never charges a read that is served from storage", async () => {
    await store("military-procurement", new Date().toISOString());
    for (let i = 0; i < 4; i++) expect((await read("military-procurement")).status).toBe(200);
    expect(limiter.keys).toEqual([]);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("once the refresh budget is spent, serves the stored list without reaching Wikimedia", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    limiter = fakeRateLimiter(0);
    mockEnv.CAPTURE_RATE_LIMITER = limiter;
    await store("military-procurement", "2020-01-01T00:00:00.000Z");
    const res = await read("military-procurement");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { list: { title: string } }).list.title).toBe("Stored");
    expect(limiter.keys).toEqual([`seed-list:${IP}`]);
    expect(upstream).not.toHaveBeenCalled();
    expect(warn.mock.calls).toEqual([
      ["seed_list.refresh_failed", { topic: "military-procurement", reason: "FetchBudgetExceededError" }],
    ]);
    warn.mockRestore();
  });

  it("reports a never-built list as unavailable when the refresh budget is spent", async () => {
    mockEnv.CAPTURE_RATE_LIMITER = fakeRateLimiter(0);
    const res = await read("infrastructure-megaprojects");
    expect(res.status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });
});
