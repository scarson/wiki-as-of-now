// ABOUTME: Shared abuse brake for anonymous routes that trigger live Wikimedia fetches: origin guard + per-IP rate limit.
// ABOUTME: One CAPTURE_RATE_LIMITER binding for all of them; a scope gives a route its own budget under the same limit.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { crossOriginRefusal } from "@/auth/origin-guard";

/** Window length of the CAPTURE_RATE_LIMITER binding (wrangler.jsonc `ratelimits`, both envs). */
const RATE_LIMIT_PERIOD_SECONDS = 60;

/** The Workers Rate Limiting binding surface consumed here (not surfaced by cf-typegen). */
interface RateLimiter {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}
interface RateLimitBindings {
  CAPTURE_RATE_LIMITER?: RateLimiter;
}

/** Thrown by a fetch that was not attempted because its caller has used up the budget. */
export class FetchBudgetExceededError extends Error {
  constructor() {
    super("Wikimedia fetch budget exceeded for this address");
    this.name = "FetchBudgetExceededError";
  }
}

/**
 * Charges one request to the caller's per-IP budget and reports whether it is still within it. Without a
 * `scope` the budget is the one shared by the routes that fetch and store a single article.
 *
 * Per-IP rate limit via the CAPTURE_RATE_LIMITER binding (per-colo counters).
 * CF-Connecting-IP is set on every edge request; the binding exists on every
 * deployed env — both absent only under local dev/preview, where we fail open.
 */
export async function chargeFetchBudget(request: Request, scope?: string): Promise<boolean> {
  const ip = request.headers.get("cf-connecting-ip");
  const limiter = (getCloudflareContext().env as unknown as RateLimitBindings).CAPTURE_RATE_LIMITER;
  if (ip === null || limiter === undefined) return true;
  // Fail open on a throwing binding, same as an absent one — the abuse brake
  // must never become an availability dependency for the routes behind it.
  try {
    return (await limiter.limit({ key: scope === undefined ? ip : `${scope}:${ip}` })).success;
  } catch {
    return true;
  }
}

/**
 * The gate a state-changing anonymous route runs before anything else: a refusal Response (403 cross-origin,
 * 429 over budget with `overBudgetMessage`), or null when the request may proceed.
 */
export async function fetchBudgetRefusal(
  request: Request,
  overBudgetMessage: string,
  scope?: string
): Promise<Response | null> {
  // Before charging the IP budget: a hostile page could otherwise drain a
  // visitor's allowance with cross-origin POSTs from their browser.
  const refusal = crossOriginRefusal(request);
  if (refusal) return refusal;
  if (await chargeFetchBudget(request, scope)) return null;
  // limit() reports only success/failure, so Retry-After is the window length — an upper bound.
  return new Response(JSON.stringify({ error: overBudgetMessage }), {
    status: 429,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "retry-after": String(RATE_LIMIT_PERIOD_SECONDS),
    },
  });
}
