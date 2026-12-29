// ABOUTME: Tests for matching an expired claim to later cited sentences elsewhere in Wikipedia.
// ABOUTME: The match only nominates pages to read; it never decides what happened.
import { describe, expect, it } from "vitest";
import { evidenceScore, prepareClaim, sourceYear } from "../../src/sources/evidence";

const claim = prepareClaim({ title: "Example Tramway", sentence: "The northern extension to Westfield will open in 2019.", due: "2019-12-31" });

describe("evidenceScore", () => {
  it("scores later sentences that share the claim's own words", () => {
    expect(evidenceScore(claim, "The extension to Westfield opened on 3 May 2021.")).toBeGreaterThanOrEqual(2);
  });
  it("ignores sentences with nothing dated from the due year on", () => {
    expect(evidenceScore(claim, "The extension to Westfield was approved in 2014.")).toBe(0);
  });
  it("can ask for dates after the due year, so an old figure is not answered by itself", () => {
    expect(evidenceScore(claim, "The extension to Westfield was surveyed in 2019.", undefined, 2020)).toBe(0);
  });
  it("does not count the article's title words, which every sentence about it shares", () => {
    expect(evidenceScore(claim, "The Example Tramway carried two million riders in 2022.")).toBe(0);
  });
});

describe("sourceYear", () => {
  it("reads the year a source gives, or one in its address", () => {
    expect(sourceYear({ url: "https://a.example/x", title: "", date: "3 May 2021", work: "" })).toBe(2021);
    expect(sourceYear({ url: "https://a.example/2020/07/x", title: "", date: "", work: "" })).toBe(2020);
    expect(sourceYear({ url: "https://a.example/x", title: "", date: "", work: "" })).toBeNull();
  });
});
