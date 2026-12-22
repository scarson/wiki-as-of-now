// ABOUTME: Tests which opened source is cited and that hand-entered details stay with the URL they were typed for.
// ABOUTME: A citation must never pair one source's URL with another source's title, publisher, or date (G2/G5).
import { describe, it, expect } from "vitest";
import { citationTarget, detailsFor, withDetail, type DetailsByUrl } from "../../src/worksheet/citation-source";
import { buildRefWikitext } from "../../src/worksheet/ref-assembler";

const A = "https://a.example/first-card";
const B = "https://b.example/second-card";

describe("citationTarget", () => {
  it("has no target before any source is opened, even if one was chosen (G5)", () => {
    expect(citationTarget(new Set(), null)).toBeNull();
    expect(citationTarget(new Set(), A)).toBeNull();
  });

  it("stays on the source opened first when another is opened, whatever their order on the page", () => {
    expect(citationTarget(new Set([B]), null)).toBe(B);
    expect(citationTarget(new Set([B, A]), null)).toBe(B);
  });

  it("follows the human's choice among opened sources, and ignores a choice that was never opened (G5)", () => {
    expect(citationTarget(new Set([B, A]), A)).toBe(A);
    expect(citationTarget(new Set([B]), A)).toBe(B);
  });
});

describe("details typed per source", () => {
  it("starts every source blank", () => {
    expect(detailsFor({}, A)).toEqual({ title: "", publisher: "", publishedDate: "" });
  });

  it("keeps each source's details apart and keeps them while another source is being cited", () => {
    let details: DetailsByUrl = {};
    details = withDetail(details, B, { title: "Title of B" });
    details = withDetail(details, B, { publishedDate: "2025-01-02" });
    expect(detailsFor(details, A).title).toBe("");
    details = withDetail(details, A, { title: "Title of A" });
    expect(detailsFor(details, B)).toEqual({ title: "Title of B", publisher: "", publishedDate: "2025-01-02" });
    expect(detailsFor(details, A).title).toBe("Title of A");
  });

  it("does not treat a URL as an inherited object property", () => {
    expect(detailsFor({}, "constructor")).toEqual({ title: "", publisher: "", publishedDate: "" });
  });

  it("never builds a citation from a mix of two sources across open and choose", () => {
    const details = withDetail({}, B, { title: "Title of B" });
    const cite = (opened: string[], chosen: string | null) => {
      const url = citationTarget(new Set(opened), chosen)!;
      return buildRefWikitext({ url, title: detailsFor(details, url).title || url, accessedDate: "2026-12-22" });
    };
    expect(cite([B], null)).toContain(`|url=${B} |title=Title of B`);
    expect(cite([B, A], null)).toContain(`|url=${B} |title=Title of B`);
    expect(cite([B, A], A)).toContain(`|url=${A} |title=${A}`);
  });
});
