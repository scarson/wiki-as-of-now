// ABOUTME: Rule-based English sentence splitter tuned for encyclopedia prose with inline reference markers.
// ABOUTME: Deterministic; keeps reference markers with the sentence they follow.

const ABBREVIATION =
  /(?:^|[\s("“'‘[–—/])(?:Mr|Mrs|Ms|Dr|Prof|St|Ste|Sr|Jr|Lt|Col|Gen|Capt|Cpt|Sgt|Maj|Cmdr|Adm|Rev|Hon|Gov|Sen|Rep|Pres|No|Nos|Vol|vol|pp|p|Art|Fig|fig|Mt|Ft|vs|v|approx|ca|c|cf|al|etc|e\.g|i\.e|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec|Bros|Dept|est|Est|Ave|Blvd|Rd|U\.S|U\.K|U\.N|E\.U|D\.C|a\.k\.a|Ph\.D|M\.D|B\.C|A\.D|feat|ft|b|d|r|fl|lit|incl|Pvt|Messrs|Mss|Op|op|Pt|pt|Eng|Univ|Assn|Inst|Int|Ch|ch|Sec|sec|Ed|ed|eds|trans|Trans)\.$/;
const COMPANY_SUFFIX = /(?:^|\s)(?:Inc|Ltd|Co|Corp|Cos|Bhd|Pty|LLC|S\.A|N\.V|plc|a\.m|p\.m)\.$/;
const INITIAL = /(?:^|[\s("“.])[A-Z]\.$/;
const BOUNDARY = /([.!?][”"’')\]]*)((?:\u0001\d+\u0002|\u0003)*)\s+(?=["“‘'([]?[\p{Lu}\p{N}\u0001])/gu;

export function splitSentences(paragraph: string): string[] {
  const out: string[] = [];
  let from = 0;
  BOUNDARY.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = BOUNDARY.exec(paragraph)) !== null) {
    const end = m.index + m[1].length;
    if (m[1][0] === "." && m[2] === "") {
      const before = paragraph.slice(Math.max(from, end - 16), end);
      if (ABBREVIATION.test(before) || INITIAL.test(before)) continue;
      // "Acme Inc. Reports" is ambiguous; a following ordinary sentence opener decides it.
      if (COMPANY_SUFFIX.test(before) && !/^["“]?(?:The|It|In|On|He|She|They|This|As|At|By|After|A|An|Its|For|From|However)\b/.test(paragraph.slice(BOUNDARY.lastIndex, BOUNDARY.lastIndex + 12))) continue;
    }
    out.push(paragraph.slice(from, end + m[2].length));
    from = m.index + m[0].length;
  }
  if (from < paragraph.length) out.push(paragraph.slice(from));
  return out;
}
