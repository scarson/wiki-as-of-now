// ABOUTME: Screen-reader text for an article lookup's progress and result, shared by the home and capture pages.
// ABOUTME: Pure; empty on error because the visible role="alert" message already announces it.
export function lookupAnnouncement(
  status: "idle" | "loading" | "done" | "error",
  result: { title: string; candidateCount: number } | null
): string {
  if (status === "loading") return "Looking up the article…";
  if (status !== "done" || result === null) return "";
  if (result.candidateCount === 0) return `${result.title}: no stale candidates found.`;
  return `${result.title}: ${result.candidateCount} candidate${result.candidateCount === 1 ? "" : "s"} found.`;
}
