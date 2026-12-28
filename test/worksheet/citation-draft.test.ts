// ABOUTME: Tests the citation-draft state rules — which opened source is cited and which details belong to it (G2/G5).
// ABOUTME: Includes a property test that a generated ref only ever carries details typed for its own URL.
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  EMPTY_CITATION_DRAFT,
  buildCitationRef,
  chooseCitedSource,
  citedSource,
  editCitationDetails,
  openSource,
  type CitationDraft,
} from "../../src/worksheet/citation-draft";

const A = "https://a.example/first";
const B = "https://b.example/second";
const ACCESSED = "2026-12-28";
const B_DETAILS = { title: "Title of SECOND source", publisher: "Second Pub", publishedDate: "2024-03-01" };
const BLANK = { title: "", publisher: "", publishedDate: "" };

const B_REF =
  "<ref>{{cite web |url=https://b.example/second |title=Title of SECOND source |publisher=Second Pub |date=2024-03-01 |access-date=2026-12-28}}</ref>";
const BLANK_A_REF =
  "<ref>{{cite web |url=https://a.example/first |title=https://a.example/first |access-date=2026-12-28}}</ref>";

function refOf(draft: CitationDraft): string | null {
  const source = citedSource(draft);
  return source && buildCitationRef(source, ACCESSED);
}

/** B opened and described first, then A opened. */
function bDescribedThenAOpened(): CitationDraft {
  return openSource(editCitationDetails(openSource(EMPTY_CITATION_DRAFT, B), B, B_DETAILS), A);
}

describe("citation draft", () => {
  it("cites nothing until a source is opened (G5)", () => {
    expect(citedSource(EMPTY_CITATION_DRAFT)).toBeNull();
  });

  it("cites the first source opened, with blank details", () => {
    expect(citedSource(openSource(EMPTY_CITATION_DRAFT, B))).toEqual({ url: B, details: BLANK });
  });

  it("keeps citing the first-opened source, with its details, when another is opened", () => {
    const draft = bDescribedThenAOpened();
    expect(draft.openedUrls).toEqual([B, A]);
    expect(refOf(draft)).toBe(B_REF);
  });

  it("shows no trace of the other source's details after switching, and restores them on switching back", () => {
    const onA = chooseCitedSource(bDescribedThenAOpened(), A);
    expect(citedSource(onA)).toEqual({ url: A, details: BLANK });
    expect(refOf(onA)).toBe(BLANK_A_REF);
    expect(refOf(chooseCitedSource(onA, B))).toBe(B_REF);
  });

  it("merges a single-field edit into the details already typed for that source", () => {
    const draft = editCitationDetails(bDescribedThenAOpened(), B, { publisher: "Corrected Pub" });
    expect(citedSource(draft)).toEqual({ url: B, details: { ...B_DETAILS, publisher: "Corrected Pub" } });
  });

  it("refuses to cite an unopened source, leaving the state unchanged (G5)", () => {
    const draft = openSource(EMPTY_CITATION_DRAFT, B);
    expect(chooseCitedSource(draft, A)).toBe(draft);
    expect(chooseCitedSource(EMPTY_CITATION_DRAFT, A)).toBe(EMPTY_CITATION_DRAFT);
  });

  it("refuses details for an unopened source, leaving the state unchanged (G5)", () => {
    const draft = openSource(EMPTY_CITATION_DRAFT, B);
    expect(editCitationDetails(draft, A, { title: "Unopened" })).toBe(draft);
  });

  it("ignores a repeat open of a source, whether or not it is the cited one", () => {
    const draft = bDescribedThenAOpened();
    expect(openSource(draft, B)).toBe(draft);
    expect(openSource(draft, A)).toBe(draft);
  });

  it("trims details and omits whitespace-only optional fields from the ref", () => {
    const details = { title: "  Padded  ", publisher: "   ", publishedDate: " 2024 " };
    expect(buildCitationRef({ url: A, details }, ACCESSED)).toBe(
      "<ref>{{cite web |url=https://a.example/first |title=Padded |date=2024 |access-date=2026-12-28}}</ref>",
    );
  });

  it("only ever builds a ref from details typed for its own URL, after any sequence of actions", () => {
    const urls = [A, B, "https://c.example/third"];
    const url = fc.constantFrom(...urls);
    const action = fc.oneof(
      fc.record({ kind: fc.constant("open" as const), url }),
      fc.record({ kind: fc.constant("choose" as const), url }),
      fc.record({
        kind: fc.constant("edit" as const),
        url,
        field: fc.constantFrom("title" as const, "publisher" as const, "publishedDate" as const),
      }),
    );

    fc.assert(
      fc.property(fc.array(action, { maxLength: 40 }), (actions) => {
        // Independent model: what is opened, what is cited, and the last value typed per URL and field.
        const opened = new Set<string>();
        let cited: string | null = null;
        const typed = new Map(urls.map((u) => [u, { ...BLANK }]));
        let draft = EMPTY_CITATION_DRAFT;

        actions.forEach((a, step) => {
          if (a.kind === "open") {
            draft = openSource(draft, a.url);
            opened.add(a.url);
            cited ??= a.url;
          } else if (a.kind === "choose") {
            draft = chooseCitedSource(draft, a.url);
            if (opened.has(a.url)) cited = a.url;
          } else {
            const value = `${a.field} ${step} typed for ${new URL(a.url).host}`;
            draft = editCitationDetails(draft, a.url, { [a.field]: value });
            if (opened.has(a.url)) typed.get(a.url)![a.field] = value;
          }

          if (cited === null) {
            expect(refOf(draft)).toBeNull();
            return;
          }
          const own = typed.get(cited)!;
          const args = [`|url=${cited}`, `|title=${own.title || cited}`];
          if (own.publisher) args.push(`|publisher=${own.publisher}`);
          if (own.publishedDate) args.push(`|date=${own.publishedDate}`);
          args.push(`|access-date=${ACCESSED}`);
          expect(refOf(draft)).toBe(`<ref>{{cite web ${args.join(" ")}}}</ref>`);
        });
      }),
    );
  });
});
