// ABOUTME: Article parser — converts raw wikitext into a structured ParsedArticle.
// ABOUTME: Deterministic and LLM-free; uses wtf_wikipedia for wikitext tokenization.
import wtf from "wtf_wikipedia";
import type { ParsedArticle, Section } from "../domain/types";
import { segmentWikitext } from "../safelane/wikitext-segments";

/** Input required to parse a Wikipedia article revision. */
export interface ParseInput {
  title: string;
  revisionId: number;
  wikitext: string;
}

/** A run of spaces this long carries no layout; readers see one space. */
const LONG_SPACE_RUN = /[^\S\n]{100,}/g;

/**
 * Removes what a reader never sees and wtf_wikipedia handles in quadratic time: comments, including one that is
 * never closed (MediaWiki hides the rest of the page; wtf keeps it, and also keeps comments over 3,000
 * characters), and very long runs of spaces. `<nowiki>` stays as is, since its content is visible text.
 */
function readableWikitext(wikitext: string): string {
  return segmentWikitext(wikitext)
    .filter(({ kind }) => kind === "text" || kind === "nowiki")
    .map(({ text }) => text)
    .join("")
    .replace(LONG_SPACE_RUN, " ");
}

/**
 * Parses a Wikipedia article's wikitext into a structured ParsedArticle.
 *
 * Each wtf section becomes a Section with its heading (empty string for the
 * lead), depth level, and trimmed non-empty sentences. Delegates all wikitext
 * tokenization to wtf_wikipedia — no hand-rolled parsing.
 */
export function parseArticle(input: ParseInput): ParsedArticle {
  const doc = wtf(readableWikitext(input.wikitext));
  const wtfSections = doc.sections();

  const sections: Section[] = wtfSections.map(s => {
    // Section.sentences() is typed as object | object[] in the bundled declarations;
    // cast to the Sentence shape we need (text() method confirmed in wtf docs and tests).
    const rawSentences = s.sentences() as Array<{ text(): string }>;
    const sentences = (Array.isArray(rawSentences) ? rawSentences : [rawSentences])
      .map(x => ({ text: x.text().trim() }))
      .filter(u => u.text.length > 0);

    return {
      heading: s.title(),
      level: s.depth(),
      sentences,
    };
  });

  return {
    title: input.title,
    revisionId: input.revisionId,
    sections,
  };
}
