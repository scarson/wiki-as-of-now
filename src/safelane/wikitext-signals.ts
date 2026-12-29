// ABOUTME: Deterministic advisory scan of revision wikitext for safe-lane signals (BLP literal, dispute templates).
// ABOUTME: Resolves comments/nowiki first so they cannot hide a live signal; no infobox-name matching (spec §4).
import {
  BLP_CATEGORIES,
  DISPUTE_TEMPLATES,
  canonicalizeCategoryTitle,
  canonicalizeTemplateName,
} from "./denylists";
import { segmentWikitext } from "./wikitext-segments";

const BLP_SET = new Set(BLP_CATEGORIES.map(canonicalizeCategoryTitle));
const DISPUTE_SET = new Set(DISPUTE_TEMPLATES.map(canonicalizeTemplateName));

/**
 * The wikitext in which a signal counts as live. Closed comments vanish (MediaWiki joins the text around them)
 * and nowiki content becomes a space.
 *
 * An unclosed comment is kept, although MediaWiki hides everything after it: the scan fails closed. Text after a
 * stray `<!--` was meant to be live and becomes live again with a one-character repair, and the only cost of
 * reading it is that a malformed page is left to a human.
 */
function liveText(wikitext: string): string {
  return segmentWikitext(wikitext)
    .map(({ kind, text }) => (kind === "comment" ? "" : kind === "nowiki" ? " " : text))
    .join("");
}

/** Returns advisory reason codes found in the live wikitext, sorted + deduped. */
export function scanWikitextSignals(wikitext: string): string[] {
  const text = liveText(wikitext);
  const codes = new Set<string>();

  // Both patterns capture everything up to the first delimiter and leave trimming and name matching to the
  // canonicalizers. The captured class excludes the opening delimiter, so no two attempts scan the same text
  // and the scan stays linear on delimiter spam, unclosed openers and long whitespace runs alike.

  // (a) literal BLP-set category links: [[Category:<title>]] or [[Category:<title>|<sort key>]].
  for (const m of text.matchAll(/\[\[([^[\]|]*)(?:\||\]\])/g)) {
    if (/^\s*category:/i.test(m[1]) && BLP_SET.has(canonicalizeCategoryTitle(m[1]))) codes.add("blp_wikitext");
  }
  // (b) dispute templates: {{<name>}} or {{<name>|...}}.
  for (const m of text.matchAll(/\{\{([^{}|]*)(?:\||\}\})/g)) {
    const name = canonicalizeTemplateName(m[1]);
    if (DISPUTE_SET.has(name)) codes.add(`dispute_template:${name}`);
  }

  return [...codes].sort();
}
