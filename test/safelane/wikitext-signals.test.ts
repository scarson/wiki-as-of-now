// ABOUTME: Tests for the deterministic advisory wikitext signal scan (src/safelane/wikitext-signals.ts).
// ABOUTME: Covers BLP-literal + dispute templates, comment/nowiki stripping, exclusions, and untrusted-input safety.
import { describe, it, expect } from "vitest";
import { scanWikitextSignals } from "../../src/safelane/wikitext-signals";
import { expectLinearGrowth } from "../helpers/growth";

describe("scanWikitextSignals", () => {
  it("flags a literal BLP category", () => {
    expect(scanWikitextSignals("Foo.\n[[Category:Living people]]")).toContain("blp_wikitext");
  });
  it("flags dispute templates with whitespace/underscore/case tolerance", () => {
    expect(scanWikitextSignals("{{ POV }}\n{{disputed_inline}}")).toEqual(
      expect.arrayContaining(["dispute_template:POV", "dispute_template:Disputed inline"])
    );
  });
  it("ignores signals inside HTML comments and <nowiki>", () => {
    expect(scanWikitextSignals("<!-- [[Category:Living people]] -->")).toEqual([]);
    expect(scanWikitextSignals("<nowiki>{{POV}}</nowiki>")).toEqual([]);
  });
  it("does NOT do infobox-name matching (intentionally excluded — spec §4)", () => {
    expect(scanWikitextSignals("{{Infobox person|name=X}}")).toEqual([]);
  });
  it("returns [] for clean non-bio wikitext", () => {
    expect(scanWikitextSignals("The rover will launch in 2017. [[Category:Spacecraft]]")).toEqual([]);
  });
  it("emits dispute codes in sorted order and deduplicated", () => {
    expect(scanWikitextSignals("{{POV}} {{POV}} {{Current}}")).toEqual([
      "dispute_template:Current",
      "dispute_template:POV",
    ]);
  });
  it("is robust to malformed/unclosed markup on untrusted input (no catastrophic backtracking)", () => {
    // bounded length classes keep this linear; must return promptly with no match
    expect(scanWikitextSignals("{{" + "a".repeat(100000))).toEqual([]);
    expect(scanWikitextSignals("[[Category:" + "b".repeat(100000))).toEqual([]);
  });

  it("is linear-time on pathological brace/bracket spam (no quadratic blowup)", () => {
    const spam = "{{".repeat(1_000_000);            // 2 MB of "{{" pairs
    const start = performance.now();
    expect(scanWikitextSignals(spam)).toEqual([]);
    expect(scanWikitextSignals("[[".repeat(1_000_000))).toEqual([]);
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(1000);
  });

  it("tolerates whitespace after the Category: prefix", () => {
    expect(scanWikitextSignals("[[Category:  Living people]]")).toContain("blp_wikitext");
  });

  it("still detects a real dispute template buried in a large body", () => {
    const body = "lorem ipsum ".repeat(50_000) + "\n{{POV}}\n" + "dolor ".repeat(50_000);
    expect(scanWikitextSignals(body)).toContain("dispute_template:POV");
  });

  describe("comments and <nowiki> are resolved in document order", () => {
    it.each([
      ["a comment opener inside <nowiki>", "<nowiki><!--</nowiki> {{POV}} text <!-- x -->"],
      ["a comment opener inside <nowiki > with whitespace in the tags", "<nowiki ><!--</nowiki > {{POV}} <!-- x -->"],
      ["a comment opener inside <NOWIKI>", "<NOWIKI><!--</NoWiki> {{POV}} <!-- x -->"],
      ["a <nowiki> opener inside a comment", "<!-- <nowiki> --> {{POV}} <!-- </nowiki> -->"],
      ["a comment opener among the attributes of an unclosed <nowiki>", "<nowiki <!-- > {{POV}} -->"],
      ["a self-closing <nowiki/>", "<nowiki/>{{POV}}</nowiki>"],
      ["a lookalike tag with a no-break space", "<nowiki\u00a0>{{POV}}</nowiki>"],
      ["a comment splitting the template name", "{{PO<!-- x -->V}}"],
      ["an unclosed <nowiki>, which MediaWiki renders as text", "<nowiki> {{POV}}"],
    ])("%s cannot hide a live template", (_name, wikitext) => {
      expect(scanWikitextSignals(wikitext)).toEqual(["dispute_template:POV"]);
    });

    it.each([
      ["inside <nowiki>", "<nowiki><!-- x --> {{POV}}</nowiki>"],
      ["inside <nowiki> closed by a tag with whitespace", "<nowiki>{{POV}}</nowiki\n>"],
      ["inside a comment that also contains <nowiki>", "<!-- <nowiki> {{POV}} -->"],
      ["between a comment opener and the first closer", "<!-- <!-- {{POV}} -->"],
    ])("a template %s is not live", (_name, wikitext) => {
      expect(scanWikitextSignals(wikitext)).toEqual([]);
    });

    it("fails closed on an unclosed comment: signals after it still count", () => {
      expect(scanWikitextSignals("Text. <!-- note {{POV}} [[Category:Living people]]")).toEqual([
        "blp_wikitext",
        "dispute_template:POV",
      ]);
    });
  });

  it("matches names padded with any amount of whitespace, and names followed by a line break", () => {
    const pad = " ".repeat(400);
    expect(scanWikitextSignals(`{{${pad}POV${pad}|date=May 2026}}`)).toEqual(["dispute_template:POV"]);
    expect(scanWikitextSignals(`[[${pad}Category:${pad}Living people${pad}|Doe]]`)).toEqual(["blp_wikitext"]);
    expect(scanWikitextSignals("{{\nPOV\n| date = May 2026\n}}")).toEqual(["dispute_template:POV"]);
  });

  it("does not treat a link to a category page as membership", () => {
    expect(scanWikitextSignals("[[:Category:Living people]]")).toEqual([]);
  });

  describe("time grows linearly on adversarial input", () => {
    const repeat = (unit: string) => (n: number) => unit.repeat(Math.ceil(n / unit.length));
    const run = (prefix: string) => (n: number) => prefix + " ".repeat(n) + "x";
    it.each<[string, (n: number) => string, number]>([
      ["unclosed <!--", repeat("<!--"), 60_000],
      ["unclosed <nowiki>", repeat("<nowiki>"), 200_000],
      ["<nowiki without >", repeat("<nowiki "), 200_000],
      ["</nowiki without >", repeat("<nowiki></nowiki "), 200_000],
      ["{{ + whitespace run", run("{{"), 2_000],
      ["{{ + line-break run", (n) => "{{" + "\n".repeat(n) + "x", 2_000],
      ["{{name + whitespace run", run("{{a"), 200_000],
      ["[[ + whitespace run", run("[["), 200_000],
      ["[[category: + whitespace run", run("[[category:"), 200_000],
      ["repeated [[category:a|", repeat("[[category:a|"), 60_000],
    ])("%s", (_name, makeInput, n) => {
      expectLinearGrowth(scanWikitextSignals, makeInput, n);
    }, 120_000);
  });
});
