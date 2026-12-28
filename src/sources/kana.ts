// ABOUTME: Turns the kana reading of a Japanese name into the Latin spellings an English article may use.
// ABOUTME: Hepburn, with long vowels written out or shortened, and n or m before b and p.

const SYLLABLES: Record<string, string> = {};
const rows: [string, string][] = [
  ["アイウエオ", "a i u e o"], ["カキクケコ", "ka ki ku ke ko"], ["ガギグゲゴ", "ga gi gu ge go"], ["サシスセソ", "sa shi su se so"],
  ["ザジズゼゾ", "za ji zu ze zo"], ["タチツテト", "ta chi tsu te to"], ["ダヂヅデド", "da ji zu de do"], ["ナニヌネノ", "na ni nu ne no"],
  ["ハヒフヘホ", "ha hi fu he ho"], ["バビブベボ", "ba bi bu be bo"], ["パピプペポ", "pa pi pu pe po"], ["マミムメモ", "ma mi mu me mo"],
  ["ヤユヨ", "ya yu yo"], ["ラリルレロ", "ra ri ru re ro"], ["ワヲン", "wa o n"],
];
for (const [kana, latin] of rows) latin.split(" ").forEach((l, i) => { SYLLABLES[kana[i]] = l; });
const SMALL_Y: Record<string, string> = { ャ: "a", ュ: "u", ョ: "o" };
const DOUBLING = "ッ";
const LONG_MARK = "ー";

function hepburn(kana: string): string | null {
  let out = "";
  let doubled = false;
  for (const c of kana.normalize("NFKC")) {
    if (c === DOUBLING) { doubled = true; continue; }
    if (c === LONG_MARK) continue;
    if (c in SMALL_Y) {
      if (!out.endsWith("i")) return null;
      const stem = out.slice(0, -1);
      out = stem + (/(?:sh|ch|j)$/.test(stem) ? "" : "y") + SMALL_Y[c];
      continue;
    }
    const s = SYLLABLES[c];
    if (!s) return null;
    out += (doubled ? (s.startsWith("ch") ? "t" : s[0]) : "") + s;
    doubled = false;
  }
  return out;
}

export function latinSpellings(kana: string): string[] {
  const full = hepburn(kana);
  if (!full) return [];
  const short = full.replace(/o[ou]/g, "o").replace(/uu/g, "u");
  return [...new Set([full, short].flatMap((s) => [s, s.replace(/n(?=[bp])/g, "m")]))];
}
