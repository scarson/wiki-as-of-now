// ABOUTME: Tests the screen-reader announcement for an article lookup's progress and result.
// ABOUTME: Errors stay silent here because the visible role="alert" already announces them.
import { describe, it, expect } from "vitest";
import { lookupAnnouncement } from "../../src/app/lookup-announcement";

describe("lookupAnnouncement", () => {
  it("announces progress and then the result count", () => {
    expect(lookupAnnouncement("loading", null)).toBe("Looking up the article…");
    expect(lookupAnnouncement("done", { title: "Ariane 6", candidateCount: 1 })).toBe("Ariane 6: 1 candidate found.");
    expect(lookupAnnouncement("done", { title: "Boeing 777X", candidateCount: 3 })).toBe("Boeing 777X: 3 candidates found.");
    expect(lookupAnnouncement("done", { title: "Quiet", candidateCount: 0 })).toBe("Quiet: no stale candidates found.");
  });

  it("says nothing when idle or on error", () => {
    expect(lookupAnnouncement("idle", null)).toBe("");
    expect(lookupAnnouncement("error", null)).toBe("");
  });
});
