// ABOUTME: Tests for the bulk wikitext-to-sentences reader used by the full-dump scan.
// ABOUTME: Covers templates, references, links, tables, sentence boundaries and page signals.
import { describe, expect, it } from "vitest";
import { readArticle } from "../../src/scan/prose";

const texts = (w: string) => readArticle(w).sentences.map((s) => s.text);

describe("readArticle", () => {
  it("expands the as-of template in each of its argument forms", () => {
    expect(texts("{{As of|2011}}, it had 5 staff.")).toEqual(["As of 2011, it had 5 staff."]);
    expect(texts("It had, {{as of|2017|09|lc=y}}, 5 staff.")).toEqual(["It had, as of September 2017, 5 staff."]);
    expect(texts("It had 5 staff {{as of|2020|12|31|lc=y|post=.}}")).toEqual(["It had 5 staff as of December 31, 2020."]);
    expect(texts("{{As of|2020|12|31|df=dmy}} it had 5.")).toEqual(["As of 31 December 2020 it had 5."]);
    expect(texts("{{As of|December 2024}}, open.")).toEqual(["As of December 2024, open."]);
    expect(texts("It had 5 {{as of|2019|alt=at the last count}}.")).toEqual(["It had 5 at the last count."]);
    expect(texts("{{As of|2019|since=y}}, it is open.")).toEqual(["Since 2019, it is open."]);
  });

  it("attaches references to the sentence they follow, resolving reused names", () => {
    const a = readArticle(
      'One opened.<ref name="x">{{cite news |url=https://a.example/1 |title=Opening day |date=3 May 2019 |work=Daily}}</ref> Two will open in 2020.<ref name=x /><ref>[https://b.example/2 Plan]</ref> Three.'
    );
    expect(a.sentences.map((s) => s.text)).toEqual(["One opened.", "Two will open in 2020.", "Three."]);
    expect(a.sentences[1].refs).toEqual([
      { url: "https://a.example/1", title: "Opening day", date: "3 May 2019", work: "Daily" },
      { url: "https://b.example/2", title: "Plan", date: "", work: "" },
    ]);
    expect(a.sentences[2].refs).toEqual([]);
  });

  it("drops infoboxes, tables, files, comments and galleries, including nested ones", () => {
    const w = `{{Infobox x|a={{b|{{c}}}}|d=will open in 2019}}
<!-- will open in 2018 -->
{| class="wikitable"
| will open {{x|2017}} || {|
| nested
|}
|}
[[File:A.jpg|thumb|A [[link]] that will open in 2016]]
Real '''bold''' ''text'' of [[Target|label]] and [[Plain]].
<gallery>
A.jpg|will open in 2015
</gallery>`;
    expect(texts(w)).toEqual(["Real bold text of label and Plain."]);
  });

  it("does not split at abbreviations, initials or decimal points", () => {
    expect(texts("St. Mary's Church in the U.S. Army zone cost approx. 3.5 million. Dr. J. K. Rowe left Jan. 5, 2019. It is No. 3.")).toEqual([
      "St. Mary's Church in the U.S. Army zone cost approx. 3.5 million.",
      "Dr. J. K. Rowe left Jan. 5, 2019.",
      "It is No. 3.",
    ]);
  });

  it("keeps heading paths and marks list items", () => {
    const a = readArticle("Lead.\n== History ==\nPast.\n=== Plans ===\n* Will open in 2019.\n== See also ==\n* [[Other]]");
    expect(a.sentences.map((s) => [s.heading, s.list, s.text])).toEqual([
      ["", false, "Lead."],
      ["History", false, "Past."],
      ["History / Plans", true, "Will open in 2019."],
    ]);
  });

  it("reports living-person, dispute and dated-maintenance signals", () => {
    const a = readArticle("{{Short description|Canadian painter}}{{POV|date=May 2020}}Text here.{{update inline|date=May 2021}}\n[[Category:Living people]]");
    expect(a.livingPerson).toBe(true);
    expect(a.disputed).toBe(true);
    expect(a.shortDescription).toBe("Canadian painter");
    expect(a.sentences[0].tagged).toBe(true);
  });

  it("survives unbalanced markup without losing later paragraphs", () => {
    expect(texts("A {{broken text.\n\nLater paragraph stands.")).toContain("Later paragraph stands.");
    expect(texts("A [[broken text.\n\nLater paragraph stands.")).toContain("Later paragraph stands.");
    expect(texts("Open <ref>never closed.\n\nLater paragraph stands.")).toContain("Later paragraph stands.");
  });

  it("renders common inline templates and decodes entities", () => {
    expect(texts("It is {{convert|12|km|mi}} long&nbsp;&ndash; {{nowrap|very long}}, cost {{US$|5 million}} in {{circa|1990}}.")).toEqual([
      "It is 12 km long – very long, cost US$5 million in c. 1990.",
    ]);
  });
});
