// ABOUTME: Builds the message shown after a batch research request — how many were queued and why the rest were not.
// ABOUTME: Pure; mirrors the per-candidate outcomes of POST /api/queue/enqueue-research.
const SKIP_REASONS: [outcome: string, label: string][] = [
  ["skipped_quota", "over the daily quota"],
  ["skipped_ineligible", "not eligible"],
  ["not_found", "no longer listed"],
  ["failed", "could not be sent, try again"],
];

/** `selected` without the claims that got a final answer; failed and unsent ones stay selected to be sent again. */
export function withoutSettled(selected: ReadonlySet<number>, results: { candidateId: number; outcome: string }[]): Set<number> {
  const settled = new Set(results.filter((r) => r.outcome !== "failed").map((r) => r.candidateId));
  return new Set([...selected].filter((id) => !settled.has(id)));
}

export function enqueueSummary(results: { outcome: string }[]): string {
  const count = (outcome: string) => results.filter((r) => r.outcome === outcome).length;
  const accepted = count("enqueued");
  const skipped = results.length - accepted;
  if (skipped === 0) return `Queued ${accepted} for research.`;

  const known = SKIP_REASONS.map(([outcome, label]) => ({ n: count(outcome), label })).filter((r) => r.n > 0);
  const unexplained = skipped - known.reduce((sum, r) => sum + r.n, 0);
  if (known.length > 0 && unexplained > 0) known.push({ n: unexplained, label: "for another reason" });
  const detail = known.length > 0 ? ` (${known.map((r) => `${r.n} ${r.label}`).join(", ")})` : "";
  return `Queued ${accepted} for research, ${skipped} skipped${detail}.`;
}
