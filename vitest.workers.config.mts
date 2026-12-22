// ABOUTME: Vitest config for the workerd (Miniflare) test pool — proves real Cloudflare bindings.
// ABOUTME: Runs test/workers/** against the research worker's wrangler config (real D1 + Queues), migrations applied.
// This config is .mts (not .ts): @cloudflare/vitest-plugin is ESM-only; a .ts config is bundled as CJS and fails to load it.
import { defineConfig } from "vitest/config";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Read the shipped D1 migrations (Node side) so the setup file can apply them to the
// Miniflare D1 inside workerd via applyD1Migrations(env.DB, env.TEST_MIGRATIONS).
const rootDir = path.dirname(fileURLToPath(import.meta.url));
const migrations = await readD1Migrations(path.join(rootDir, "migrations"));

/** Upstream used by test/workers/source-fetch.test.ts; any other host answers 599 so a stray fetch is obvious. */
function upstreamFixture(request: Request): Response {
  const url = new URL(request.url);
  const html = { "content-type": "text/html; charset=utf-8" };
  if (url.hostname === "source.example.com") {
    if (url.pathname === "/moved") {
      return new Response(null, { status: 302, headers: { location: "https://other.example.com/final" } });
    }
    if (url.pathname === "/no-content") return new Response(null, { status: 204, headers: html });
    if (url.pathname === "/page") return new Response("<p>The bridge opened in 2021.</p>", { headers: html });
  }
  if (url.hostname === "other.example.com") {
    return new Response("<p>Text from the redirect target.</p>", { headers: html });
  }
  return new Response(`unexpected outbound fetch: ${url.hostname}`, { status: 599 });
}

export default defineConfig({
  plugins: [
    cloudflareTest({
      // The research wrangler config marks the AI binding `remote: true` (Workers AI has no local
      // simulator, so `wrangler dev` proxies to the real account). In the test pool that would start
      // a remote proxy session, which requires a logged-in Cloudflare account and fails in CI
      // ("You must be logged in to use wrangler dev in remote mode"). Tests never call env.AI.run()
      // (the default provider is the stub, CC-7) — they only thread the binding through — so disabling
      // remote bindings keeps env.AI defined via Miniflare while skipping the login-gated proxy.
      remoteBindings: false,
      wrangler: { configPath: "./workers/research/wrangler.jsonc" },
      miniflare: {
        // RESEARCH_KILL_SWITCH is empty here so research is ENABLED by default in tests; the kill-switch
        // test overrides it per-call (passing "1" to worker.queue) to prove the consumer pauses.
        bindings: { TEST_MIGRATIONS: migrations, RESEARCH_KILL_SWITCH: "" },
        // Every outbound fetch from a test lands here instead of the internet, so workerd's own fetch
        // semantics (redirect handling, null bodies) can be exercised against a known upstream.
        outboundService: upstreamFixture,
      },
    }),
  ],
  resolve: {
    // src/app/** route handlers use the "@/*" → "./src/*" alias (the Next.js convention, matching
    // tsconfig paths). Next's bundler resolves it in production; the workerd pool imports those
    // route handlers directly, so it needs the same alias to resolve their imports.
    alias: { "@": path.join(rootDir, "src") },
  },
  test: {
    include: ["test/workers/**/*.test.ts"],
    setupFiles: ["./test/workers/apply-migrations.ts"],
  },
});
