// ABOUTME: Tests for picking the few passages of a long page that could settle an expired claim.
// ABOUTME: Every passage must be a word-for-word piece of one line of the page, so a quote from it can be checked.
import { describe, expect, it } from "vitest";
import { findPassages } from "../../src/sources/passages";
import { evaluateQuote } from "../../src/research/verbatim-check";
import type { UntrustedSourceText } from "../../src/research/source-fetch";

const claim = { title: "Example Tramway", sentence: "The northern extension to Westfield will open in 2019.", due: "2019-12-31", plan: true };
const filler = "The council met on Tuesday to discuss parking and other matters.\n".repeat(40);

describe("findPassages", () => {
  it("puts the line that reports the outcome first", () => {
    const page = `${filler}The Example Tramway extension to Westfield opened to passengers on 3 May 2021.\n${filler}`;
    expect(findPassages(claim, page)[0]).toBe("The Example Tramway extension to Westfield opened to passengers on 3 May 2021.");
  });
  it("cuts very long lines into sentences that are still word for word on the page", () => {
    const long = `${"Trams are popular with visitors from the region. ".repeat(20)}The Westfield extension opened in 2021. ${"Tickets can be bought on board every day. ".repeat(20)}`;
    const [first] = findPassages(claim, long);
    expect(first).toContain("The Westfield extension opened in 2021.");
    expect([...first].length).toBeLessThanOrEqual(500);
    expect(evaluateQuote(long as unknown as UntrustedSourceText, "The Westfield extension opened in 2021.")).toBe("matched");
    expect(long).toContain(first);
  });
  it("returns nothing from a page that shares no words with the claim", () => {
    expect(findPassages(claim, filler)).toEqual([]);
  });
  it("returns no more passages than asked for", () => {
    expect(findPassages(claim, "The Westfield extension opened in 2021.\nThe Westfield extension carried 4,000 riders in 2022.\nWestfield extension works ended in 2020.\n", 2)).toHaveLength(2);
  });
  it("prefers a newer date to a repeat of the old figure", () => {
    const c = { title: "Smallville", sentence: "As of 2010, the town had a population of 4,120.", due: "2010-12-31", plan: false };
    const page = "Population of the town in 2010: 4,120\nPopulation of the town in 2020: 4,390\n";
    expect(findPassages(c, page)[0]).toContain("2020");
  });
});
