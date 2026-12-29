// ABOUTME: Single-article lookup orchestrator — fetch → parse → detect → persist → audit.
// ABOUTME: Deterministic (no LLM, G10); supplies asOfYear from the app clock, keeping the detector clockless.
import type { SqlExecutor } from "../db/client";
import type { EligibilityDecision } from "../domain/types";
import { articleStatement, candidateStatements, getArticleCapture, type PersistedCandidate } from "../db/articles";
import { appendStatement } from "../db/audit-log";
import { verdictStatement } from "../db/eligibility-verdicts";
import { evaluatePersistedEligibility } from "../safelane/persisted-eligibility";
import { parseArticle } from "../detector/parse";
import { detectStaleClaims, DETECTOR_VERSION } from "../detector/detect";
import { fetchArticle, toArticleMetadata, type FetchLike, type FetchedArticle } from "./wikimedia";
import { evaluateEligibility, GATE_VERSION } from "../safelane/eligibility";

export interface LookupOptions {
  fetchFn?: FetchLike;
  userAgent?: string;
  /** Reference year the detector compares against. Defaults to the current UTC year. */
  asOfYear?: number;
  /** Reference instant the safe-lane freshness check compares against. Defaults to the app clock. */
  now?: Date;
}

/** Summary returned to the API/UI after a lookup. `candidates` is the persisted (read-back) set. */
export interface LookupResult {
  pageId: number;
  title: string;
  revisionId: number;
  candidateCount: number;
  candidates: PersistedCandidate[];
  eligibility: EligibilityDecision["eligibility"];
  reasons: string[];
}

/**
 * Looks up a Wikipedia article by title, runs the deterministic detector over it,
 * persists the article and its stale candidates, records an audit event, and
 * returns the persisted candidates.
 *
 * The detector is consumed unchanged and stays clockless: "as of now" is an
 * application concern, so `asOfYear` is supplied here (default: the current UTC
 * year) and injectable for deterministic tests. The fetched wikitext is untrusted
 * data — it flows only into the parser/detector, never to a model or as
 * instructions. The audit payload is identifiers only (no title/content).
 */
export async function lookupAndPersist(
  db: SqlExecutor,
  title: string,
  options: LookupOptions = {}
): Promise<LookupResult> {
  const fetched = await fetchArticle(title, { fetchFn: options.fetchFn, userAgent: options.userAgent });
  return persistFetchedArticle(db, fetched, options);
}

export async function persistFetchedArticle(
  db: SqlExecutor,
  fetched: FetchedArticle,
  options: Pick<LookupOptions, "asOfYear" | "now">
): Promise<LookupResult> {
  const asOfYear = options.asOfYear ?? new Date().getUTCFullYear();
  const parsed = parseArticle({
    title: fetched.title,
    revisionId: fetched.revisionId,
    wikitext: fetched.wikitext,
  });
  const candidates = detectStaleClaims(parsed, asOfYear);

  // Safe-lane eligibility: deterministic, fail-closed verdict over the same-snapshot metadata.
  // The gate stays clock-free; `now` is supplied here (app clock, injectable in tests). The verdict
  // is persisted as a cheap pre-filter / audit-history record, but it is NEVER the surfacing authority —
  // the easy-win lane re-fetches and re-runs the gate at point-of-use before surfacing anything (spec §6).
  const decision = evaluateEligibility(toArticleMetadata(fetched), options.now ?? new Date(), GATE_VERSION);

  // One shared revision id: article row, candidates, and verdict all describe this exact snapshot.
  const liveRev = fetched.revisionId;

  const article = articleStatement(db, {
    pageId: fetched.pageId,
    title: fetched.title,
    revisionId: liveRev,
    fetchedAt: fetched.fetchedAt,
  });
  const claims = await candidateStatements(db, fetched.pageId, liveRev, candidates);
  const verdict = verdictStatement(db, {
    pageId: fetched.pageId,
    revisionId: liveRev,
    gateVersion: GATE_VERSION,
    eligibility: decision.eligibility,
    reasons: decision.reasons,
    evaluatedAt: new Date().toISOString(),
  });

  const lookupAudit = appendStatement(db, {
    actor: "system",
    eventType: "article.lookup",
    payload: {
      pageId: fetched.pageId,
      revisionId: liveRev,
      candidateCount: candidates.length,
      detectorVersion: DETECTOR_VERSION,
    },
  });

  // Identifiers/codes only — never title, wikitext, or any document content (G13/R4-7).
  const eligibilityAudit = appendStatement(db, {
    actor: "system",
    eventType: "article.eligibility",
    payload: {
      pageId: fetched.pageId,
      revisionId: liveRev,
      namespace: fetched.namespace,
      blpProbe: fetched.blpProbe,
      eligibility: decision.eligibility,
      recentlyEdited: decision.reasons.includes("recently_edited"),
      reasons: decision.reasons,
      fetchedAt: fetched.fetchedAt,
      gateVersion: GATE_VERSION,
      probeFired: fetched.blpProbe === "present",
      wikitextFired: decision.reasons.some(r => r === "blp_wikitext" || r.startsWith("dispute_template:")),
    },
  });

  await db.batch([article, ...claims, verdict, lookupAudit, eligibilityAudit]);

  // An overlapping capture can win before or after our batch. Return the stored snapshot in either case.
  const persisted = await getArticleCapture(db, fetched.pageId);
  const eligibility = await evaluatePersistedEligibility(db, fetched.pageId, persisted.revisionId);
  return {
    pageId: fetched.pageId,
    ...persisted,
    candidateCount: persisted.candidates.length,
    ...eligibility,
  };
}
