// ABOUTME: Splits untrusted wikitext into text, comment and <nowiki> segments in document order, as MediaWiki does.
// ABOUTME: One forward pass, linear in input length (SAFE-1); callers decide what each segment kind means to them.

export interface WikitextSegment {
  /** `unclosed_comment` runs from a `<!--` that is never closed to the end of the text. */
  kind: "text" | "comment" | "unclosed_comment" | "nowiki";
  text: string;
}

// MediaWiki's whitespace here is ASCII only. JavaScript's \s also matches characters such as U+00A0, which
// would accept tags that MediaWiki shows as text and so hide live content that follows them.
const OPENER = /<!--|<nowiki(?:[ \t\r\n\f\v]|\/>|>)/gi;
const NOWIKI_CLOSER = /<\/nowiki[ \t\r\n\f\v]*>/gi;

/**
 * Whichever opener comes first wins: `<!--` inside `<nowiki>` is literal, and `<nowiki>` inside a comment is
 * hidden. A `<nowiki>` that is never closed is literal text, as in MediaWiki's preprocessor. The segments'
 * texts concatenate to the input.
 *
 * Every search either moves the position past what it scanned or, when it finds nothing, is never repeated.
 * Other tags whose content MediaWiki protects (`<pre>`, `<ref>`, `<math>`, ...) are not modelled.
 */
export function segmentWikitext(wikitext: string): WikitextSegment[] {
  const segments: WikitextSegment[] = [];
  let emitted = 0;
  const emit = (kind: WikitextSegment["kind"], start: number, end: number): void => {
    if (start > emitted) segments.push({ kind: "text", text: wikitext.slice(emitted, start) });
    if (end > start) segments.push({ kind, text: wikitext.slice(start, end) });
    emitted = end;
  };

  let tagsCanEnd = true;
  let nowikiCanClose = true;
  OPENER.lastIndex = 0;
  for (let opener = OPENER.exec(wikitext); opener !== null; opener = OPENER.exec(wikitext)) {
    const start = opener.index;

    if (opener[0] === "<!--") {
      const close = wikitext.indexOf("-->", start + 4);
      if (close === -1) {
        emit("unclosed_comment", start, wikitext.length);
        break;
      }
      emit("comment", start, close + 3);
      OPENER.lastIndex = close + 3;
      continue;
    }

    if (!tagsCanEnd) continue;
    const tagEnd = wikitext.indexOf(">", start);
    if (tagEnd === -1) {
      tagsCanEnd = false;
      continue;
    }
    // Past the tag's attributes in every case, so a `<!--` among them never opens a comment.
    OPENER.lastIndex = tagEnd + 1;
    if (wikitext[tagEnd - 1] === "/") {
      emit("nowiki", start, tagEnd + 1);
    } else if (nowikiCanClose) {
      NOWIKI_CLOSER.lastIndex = tagEnd + 1;
      if (NOWIKI_CLOSER.exec(wikitext) === null) {
        nowikiCanClose = false;
      } else {
        emit("nowiki", start, NOWIKI_CLOSER.lastIndex);
        OPENER.lastIndex = NOWIKI_CLOSER.lastIndex;
      }
    }
  }
  emit("text", wikitext.length, wikitext.length);
  return segments;
}
