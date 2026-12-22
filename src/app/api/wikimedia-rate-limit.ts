// ABOUTME: Shared guard for anonymous routes that fetch from Wikimedia — origin check, then a per-IP limit.
// ABOUTME: One budget covers all of them, so using a second route does not buy more upstream requests.
import { crossOriginRefusal } from "@/auth/origin-guard";

/** Window length of the CAPTURE_RATE_LIMITER binding (wrangler.jsonc `ratelimits`, both envs). */
const RATE_LIMIT_PERIOD_SECONDS = 60;

/** The Workers Rate Limiting binding surface this guard consumes (not surfaced by cf-typegen). */
interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
interface RateLimitBindings {
  CAPTURE_RATE_LIMITER?: RateLimiter;
}

/** Returns the refusal Response (403 cross-origin, 429 over budget), or null when the request may proceed. */
export async function wikimediaRequestRefusal(request: Request, env: unknown): Promise<Response | null> {
  // Before charging the IP budget: a hostile page could otherwise drain a
  // visitor's allowance with cross-origin POSTs from their browser.
  const refusal = crossOriginRefusal(request);
  if (refusal) return refusal;

  // Per-IP rate limit via the CAPTURE_RATE_LIMITER binding (per-colo counters).
  // CF-Connecting-IP is set on every edge request; the binding exists on every
  // deployed env — both absent only under local dev/preview, where we fail open.
  const ip = request.headers.get("cf-connecting-ip");
  const limiter = (env as RateLimitBindings).CAPTURE_RATE_LIMITER;
  if (ip === null || limiter === undefined) return null;

  // Fail open on a throwing binding, same as an absent one — the abuse brake
  // must never become an availability dependency.
  let success = true;
  try {
    ({ success } = await limiter.limit({ key: ip }));
  } catch {
    success = true;
  }
  if (success) return null;

  // limit() reports only success/failure, so Retry-After is the window length — an upper bound.
  return new Response(JSON.stringify({ error: "Too many requests from this address — try again shortly" }), {
    status: 429,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "retry-after": String(RATE_LIMIT_PERIOD_SECONDS),
    },
  });
}
