// ABOUTME: Tests the message shown after a batch research request — accepted count plus why the rest were skipped.
// ABOUTME: Covers every per-candidate outcome the batch route can return.
import { describe, it, expect } from "vitest";
import { enqueueSummary, withoutSettled } from "../../src/app/queue/enqueue-summary";

const results = (...outcomes: string[]) => outcomes.map((outcome) => ({ outcome }));

describe("enqueueSummary", () => {
  it("reports an all-accepted batch without a skip clause", () => {
    expect(enqueueSummary(results("enqueued", "enqueued"))).toBe("Queued 2 for research.");
  });

  it("names the reason and count for each kind of skip", () => {
    expect(enqueueSummary(results("enqueued", "skipped_quota", "skipped_quota", "skipped_ineligible", "not_found"))).toBe(
      "Queued 1 for research, 4 skipped (2 over the daily quota, 1 not eligible, 1 no longer listed)."
    );
  });

  it("says that a failed request can be tried again", () => {
    expect(enqueueSummary(results("enqueued", "failed"))).toBe("Queued 1 for research, 1 skipped (1 could not be sent, try again).");
  });

  it("still counts an outcome it has no wording for", () => {
    expect(enqueueSummary(results("something_else"))).toBe("Queued 0 for research, 1 skipped.");
    expect(enqueueSummary(results("something_else", "skipped_quota"))).toBe(
      "Queued 0 for research, 2 skipped (1 over the daily quota, 1 for another reason)."
    );
  });
});

describe("withoutSettled", () => {
  it("keeps failed and unsent claims selected, and drops every claim that got an answer", () => {
    const answers = [
      { candidateId: 1, outcome: "enqueued" },
      { candidateId: 2, outcome: "failed" },
      { candidateId: 3, outcome: "skipped_quota" },
    ];
    expect(withoutSettled(new Set([1, 2, 3, 4]), answers)).toEqual(new Set([2, 4]));
  });
});
