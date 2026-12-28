// ABOUTME: Bulk wikitext reader — turns one article's raw wikitext into prose sentences with their references.
// ABOUTME: Deterministic, network-free and linear-time, so all of English Wikipedia can be read from a dump.
import {
  BLP_CATEGORIES,
  DISPUTE_TEMPLATES,
  canonicalizeCategoryTitle,
  canonicalizeTemplateName,
} from "../safelane/denylists";
import { splitSentences } from "./sentences";

/** A cited source as the article gives it. Empty strings mean the article does not say. */
export interface CitedSource {
  url: string;
  title: string;
  date: string;
  work: string;
}

export interface ProseSentence {
  text: string;
  /** Heading path, e.g. "History / Plans"; empty for the lead. */
  heading: string;
  /** True when the sentence sits in a bulleted or numbered list. */
  list: boolean;
  /** Paragraph ordinal, so neighbours are only taken from the same paragraph. */
  paragraph: number;
  refs: CitedSource[];
  /** True when editors have already tagged this sentence as needing an update. */
  tagged: boolean;
}

export interface ReadArticle {
  sentences: ProseSentence[];
  shortDescription: string;
  livingPerson: boolean;
  disputed: boolean;
  /** Editors placed an article- or section-level "needs updating" banner. */
  updateBanner: boolean;
  /** Every external source cited anywhere in the article. */
  sources: CitedSource[];
}

const REF_OPEN = "\u0001";
const REF_CLOSE = "\u0002";
const TAGGED = "\u0003";

const BLP_SET = new Set(BLP_CATEGORIES.map(canonicalizeCategoryTitle));
const DISPUTE_SET = new Set(DISPUTE_TEMPLATES.map(canonicalizeTemplateName));

const SKIPPED_SECTIONS =
  /^(?:references|notes|see also|external links|further reading|bibliography|sources|citations|footnotes|notes and references|works cited|filmography|discography|publications|selected publications|selected works|works)$/i;

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const ENTITIES: Record<string, string> = {
  nbsp: " ", ndash: "–", mdash: "—", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'",
  thinsp: " ", ensp: " ", emsp: " ", minus: "−", times: "×", hellip: "…", deg: "°",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", pound: "£", euro: "€", middot: "·", frac12: "½",
  zwj: "", zwnj: "", shy: "", bull: "•", prime: "′", Prime: "″", sup2: "²", sup3: "³",
};

export function decodeEntities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(#x?[0-9a-fA-F]{1,6}|[a-zA-Z0-9]{2,8});/g, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 31 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : " ";
    }
    return ENTITIES[body] ?? whole;
  });
}

/** Index just past the `close` that balances the `open` at `start`, or -1. */
function balancedEnd(s: string, start: number, open: string, close: string): number {
  let depth = 0;
  let i = start;
  for (;;) {
    const c = s.indexOf(close, i);
    if (c < 0) return -1;
    let o = s.indexOf(open, i);
    while (o >= 0 && o < c) {
      depth++;
      o = s.indexOf(open, o + 2);
    }
    depth--;
    i = c + 2;
    if (depth === 0) return i;
  }
}

/** Splits template or link innards at top-level pipes. */
function splitArgs(inner: string): string[] {
  if (!inner.includes("{{") && !inner.includes("[[")) return inner.split("|");
  const out: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < inner.length; i++) {
    const two = inner[i] + inner[i + 1];
    if (two === "{{" || two === "[[") { depth++; i++; }
    else if (two === "}}" || two === "]]") { depth--; i++; }
    else if (inner[i] === "|" && depth <= 0) { out.push(inner.slice(from, i)); from = i + 1; }
  }
  out.push(inner.slice(from));
  return out;
}

interface TemplateArgs {
  positional: string[];
  named: Map<string, string>;
}

function readArgs(parts: string[]): TemplateArgs {
  const positional: string[] = [];
  const named = new Map<string, string>();
  for (const p of parts) {
    const m = /^\s*([\w -]{1,30}?)\s*=/.exec(p);
    if (m) {
      const value = p.slice(m[0].length).trim();
      if (/^\d+$/.test(m[1])) positional[Number(m[1]) - 1] = value;
      else named.set(m[1].toLowerCase(), value);
    } else positional.push(p.trim());
  }
  return { positional: Array.from(positional, (p) => p ?? ""), named };
}

function dateText(y: string, m: string | undefined, d: string | undefined, dmy: boolean): string {
  if (!m) return y;
  const n = Number(m);
  const month = n >= 1 && n <= 12 ? MONTHS[n - 1] : m;
  if (!d) return `${month} ${y}`;
  const day = String(Number(d) || d);
  return dmy ? `${day} ${month} ${y}` : `${month} ${day}, ${y}`;
}

function asOfText(a: TemplateArgs): string {
  const on = (k: string) => /^(?:y|yes|on|true|1)$/i.test(a.named.get(k) ?? "");
  const post = a.named.get("post") ?? "";
  const alt = a.named.get("alt");
  if (alt) return clean(alt) + post;
  const [y = "", m, d] = a.positional;
  if (!y) return "";
  const dmy = a.named.has("df") && !/^(?:us|mdy|md)$/i.test(a.named.get("df") ?? "");
  const date = dateText(clean(y), m && clean(m), d, dmy);
  const lead = on("since") ? "Since" : on("bare") ? "" : "As of";
  const pre = a.named.get("pre");
  const text = [on("lc") ? lead.toLowerCase() : lead, pre, date].filter(Boolean).join(" ");
  return text + post;
}

const first = (a: TemplateArgs) => clean(a.positional[0] ?? "");
const firstTwo = (a: TemplateArgs) => a.positional.slice(0, 2).map((p) => clean(p)).join(" ").trim();
const second = (a: TemplateArgs) => clean(a.positional[1] ?? "");
const money = (sign: string) => (a: TemplateArgs) => sign + first(a);
const shipPrefix = (prefix: string) => (a: TemplateArgs) => `${prefix} ${first(a)}`;
const givenDate = (a: TemplateArgs) => {
  const [y = "", m, d] = a.positional;
  return dateText(clean(y), m, d, /^y/i.test(a.named.get("df") ?? ""));
};

/** Inline templates whose rendered text belongs in the sentence. Anything not listed renders as nothing. */
const RENDER: Record<string, (a: TemplateArgs) => string> = {
  "as of": asOfText,
  convert: (a) => {
    const [v = "", u = "", u2 = "", u3 = ""] = a.positional;
    return /^(?:to|and|-|–|by|x|\+)$/.test(u.trim()) ? `${v} ${u} ${u2} ${u3}` : `${v} ${u}`;
  },
  nowrap: first, nobr: first, small: first, smaller: first, big: first, abbr: first, tooltip: first, em: first, strong: first,
  "visible anchor": first, vanchor: first, linktext: first, "not a typo": first, sic: first, tq: first, formatnum: first,
  nts: first, val: first, number: first, bold: first, nihongo: first, "nihongo foot": first, "linked name": first, mono: first,
  lang: second, langx: second, transliteration: (a) => clean(a.positional[a.positional.length - 1] ?? ""),
  transl: (a) => clean(a.positional[a.positional.length - 1] ?? ""),
  ill: (a) => a.named.has("lt") ? clean(a.named.get("lt") ?? "") : first(a), "interlanguage link": first,
  circa: (a) => `c. ${first(a)}`,
  "us$": money("US$"), usd: money("US$"), "a$": money("A$"), aud: money("A$"), "ca$": money("CA$"), cad: money("CA$"),
  gbp: money("£"), "£": money("£"), "pound sterling": money("£"), "€": money("€"), euro: money("€"), eur: money("€"),
  inr: money("₹"), "₹": money("₹"), "indian rupee": money("₹"), currency: firstTwo, "nz$": money("NZ$"), jpy: money("¥"), "¥": money("¥"),
  frac: (a) => a.positional.map((p) => clean(p)).join("/"), fraction: (a) => a.positional.map((p) => clean(p)).join("/"),
  spaces: () => " ", nbsp: () => " ", space: () => " ", snd: () => " – ", spnd: () => " – ", spaced: () => " – ",
  "spaced ndash": () => " – ", "–": () => "–", ndash: () => "–", mdash: () => "—", "—": () => "—", "'": () => "'", "'s": () => "'s", "\"'": () => "\"'", "'\"": () => "'\"",
  "start date": givenDate, "end date": givenDate, "start date and age": givenDate, "film date": givenDate, date: first, dts: givenDate,
  uss: shipPrefix("USS"), hms: shipPrefix("HMS"), ss: shipPrefix("SS"), mv: shipPrefix("MV"), hmas: shipPrefix("HMAS"),
  hmcs: shipPrefix("HMCS"), ins: shipPrefix("INS"), rms: shipPrefix("RMS"), usns: shipPrefix("USNS"),
  ship: firstTwo, sclass: (a) => `${first(a)}-class ${second(a)}`, "sclass2": (a) => `${first(a)}-class ${second(a)}`, sclassd: (a) => `${first(a)}-class ${second(a)}`,
  flag: first, flagcountry: first, flagu: first, fbw: first, nft: first, nfb: first, fb: first,
  "us patent": first, percentage: first, chem: (a) => a.positional.map((p) => clean(p)).join(""), chem2: first, station: first, stn: first, rws: first, lnl: firstTwo, "section link": first,
  "no.": () => "No.", numero: first, "bce": first, "ce": first,
};

const UPDATE_TAGS = /^(?:update inline|update needed|update after|needs update|out of date|outdated inline|update-inline|when\?|as of\?)$/;
const UPDATE_BANNERS = /^(?:update|outdated|out of date|update section|update-section|outdated section|recentism)$/;
const CITE_TEMPLATE = /^(?:cite |citation$|cite$)/;

const TOKEN = /\{\{|\[\[|\{\||\[(?=(?:https?:)?\/\/)/g;

/** Renders wikitext to plain text, keeping only the private reference and tag markers. */
function clean(s: string): string {
  if (!/[{[]/.test(s)) return s;
  let out = "";
  let at = 0;
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  const resume = (i: number) => { at = i; TOKEN.lastIndex = i; };
  while ((m = TOKEN.exec(s)) !== null) {
    const i = m.index;
    out += s.slice(at, i);
    if (m[0] === "{{") {
      const end = balancedEnd(s, i, "{{", "}}");
      if (end < 0) {
        const para = s.indexOf("\n\n", i);
        resume(para < 0 ? s.length : para);
        continue;
      }
      const inner = s.slice(i + 2, end - 2);
      const nameEnd = inner.search(/[|\n<]/);
      const name = (nameEnd < 0 ? inner : inner.slice(0, nameEnd)).replace(/_/g, " ").trim().toLowerCase();
      const render = RENDER[name];
      if (render) out += render(readArgs(splitArgs(inner).slice(1)));
      else if (UPDATE_TAGS.test(name)) out += TAGGED;
      resume(end);
    } else if (m[0] === "[[") {
      const end = balancedEnd(s, i, "[[", "]]");
      const para = s.indexOf("\n\n", i);
      if (end < 0 || (para >= 0 && para < end && !/^\[\[(?:file|image):/i.test(s.slice(i, i + 9)))) {
        at = i + 2; TOKEN.lastIndex = at;
        continue;
      }
      const inner = s.slice(i + 2, end - 2);
      if (/^\s*(?:file|image|category|media)\s*:/i.test(inner)) { /* not prose */ }
      else {
        const parts = splitArgs(inner);
        const label = parts.length > 1 ? parts[parts.length - 1] : inner.replace(/^:/, "").replace(/#.*$/, (h) => h.replace("#", " § "));
        out += clean(label);
      }
      resume(end);
    } else if (m[0] === "{|") {
      const end = balancedEnd(s, i, "{|", "|}");
      resume(end < 0 ? s.length : end);
    } else {
      const close = s.indexOf("]", i);
      const nl = s.indexOf("\n", i);
      if (close < 0 || (nl >= 0 && nl < close)) { at = i; TOKEN.lastIndex = i + 1; out += s.slice(i, i + 1); at = i + 1; continue; }
      const inner = s.slice(i + 1, close);
      const sp = inner.indexOf(" ");
      if (sp > 0) out += clean(inner.slice(sp + 1));
      resume(close + 1);
    }
  }
  return out + s.slice(at);
}

function plain(s: string): string {
  return decodeEntities(clean(s).replace(/<[^>]*>/g, "").replace(/'{2,}/g, "")).replace(/\s+/g, " ").trim();
}

/** Reads the first external source out of a reference's content. */
export function readCitation(raw: string): CitedSource | null {
  const t = raw.indexOf("{{");
  if (t >= 0) {
    const end = balancedEnd(raw, t, "{{", "}}");
    if (end > 0) {
      const parts = splitArgs(raw.slice(t + 2, end - 2));
      if (CITE_TEMPLATE.test(parts[0].trim().toLowerCase())) {
        const { named } = readArgs(parts.slice(1));
        const url = (named.get("url") || named.get("chapter-url") || "").trim();
        if (!/^https?:\/\//i.test(url)) return null;
        return {
          url: decodeEntities(url),
          title: plain(named.get("title") ?? ""),
          date: plain(named.get("date") || named.get("year") || ""),
          work: plain(named.get("work") || named.get("website") || named.get("newspaper") || named.get("publisher") || named.get("magazine") || named.get("agency") || ""),
        };
      }
    }
  }
  const link = /\[(https?:\/\/[^\s\]]+)(?:\s+([^\]]*))?\]/.exec(raw) ?? /(https?:\/\/[^\s<|}\]]+)/.exec(raw);
  if (!link) return null;
  return { url: decodeEntities(link[1]), title: plain(link[2] ?? ""), date: "", work: "" };
}

const DROPPED_ELEMENTS = /<(gallery|timeline|math|syntaxhighlight|source|score|chem|imagemap|templatestyles|poem|blockquote|table)\b[^>]*?(?:\/>|>[\s\S]*?<\/\1\s*>)/gi;
const REF = /<ref\b([^>]*?)(\/>|>)/gi;

export function readArticle(wikitext: string): ReadArticle {
  const text = wikitext.includes("<!--") ? wikitext.replace(/<!--[\s\S]*?-->/g, "") : wikitext;

  // References → numbered markers, so a period can still be seen as the end of its sentence.
  const contents: (CitedSource | null)[] = [];
  const byName = new Map<string, number>();
  const names: string[] = [];
  let body = "";
  let at = 0;
  REF.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = REF.exec(text)) !== null) {
    const name = /\bname\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'/>]+))/i.exec(m[1]);
    const key = (name?.[1] ?? name?.[2] ?? name?.[3] ?? "").trim();
    let end = m.index + m[0].length;
    const id = contents.length;
    if (m[2] === ">" && !m[1].endsWith("/")) {
      const close = text.indexOf("</ref", end);
      if (close < 0 || close - end > 20000) { body += text.slice(at, m.index); at = end; continue; }
      const cited = readCitation(text.slice(end, close));
      contents.push(cited);
      if (key && cited && !byName.has(key)) byName.set(key, id);
      const gt = text.indexOf(">", close);
      end = gt < 0 ? text.length : gt + 1;
    } else contents.push(null);
    names[id] = key;
    body += text.slice(at, m.index) + REF_OPEN + id + REF_CLOSE;
    at = end;
    REF.lastIndex = end;
  }
  body += text.slice(at);
  const refAt = (id: number): CitedSource | null => contents[id] ?? (names[id] ? contents[byName.get(names[id]) ?? -1] ?? null : null);

  let livingPerson = false;
  for (const c of body.matchAll(/\[\[\s*category\s*:\s*([^\]|\n]{1,255})/gi)) {
    if (BLP_SET.has(canonicalizeCategoryTitle("Category:" + c[1]))) { livingPerson = true; break; }
  }
  let disputed = false;
  let updateBanner = false;
  for (const t of body.matchAll(/\{\{\s*([^{}|\n]{1,60}?)\s*(?=\||\}\})/g)) {
    const name = canonicalizeTemplateName(t[1]);
    if (DISPUTE_SET.has(name)) disputed = true;
    if (UPDATE_BANNERS.test(name.toLowerCase())) updateBanner = true;
  }
  const sd = /\{\{\s*short description\s*\|\s*(?:1\s*=\s*)?([^|}]*)/i.exec(body);

  const prose = clean(body.replace(DROPPED_ELEMENTS, " ").replace(/<br\s*\/?>/gi, " "));
  const sentences: ProseSentence[] = [];
  const path: string[] = [];
  let skipping = 0;
  let paragraph = 0;
  for (const rawLine of prose.split("\n")) {
    const line = rawLine.trim();
    if (line === "") continue;
    const h = /^(={2,6})\s*(.+?)\s*\1/.exec(line);
    if (h) {
      const level = h[1].length - 2;
      const title = plain(h[2].replace(/[\u0001-\u0003]/g, "").replace(/\u0001\d*\u0002?/g, ""));
      if (skipping && level + 1 <= skipping) skipping = 0;
      if (!skipping && SKIPPED_SECTIONS.test(title)) skipping = level + 1;
      path.length = Math.min(path.length, level);
      while (path.length < level) path.push("");
      path[level] = title;
      continue;
    }
    if (skipping) continue;
    if (/^[|!}]/.test(line)) continue;
    const list = /^[*#:;]/.test(line);
    const content = line.replace(/^[*#:;\s]+/, "");
    if (content.length < 4) continue;
    paragraph++;
    const flat = decodeEntities(content.replace(/<\/?[a-zA-Z][^>]*>/g, "").replace(/'{2,}/g, "")).replace(/[ \t\u00a0]+/g, " ");
    for (const piece of splitSentences(flat)) {
      const refs: CitedSource[] = [];
      for (const r of piece.matchAll(/\u0001(\d+)\u0002/g)) {
        const c = refAt(Number(r[1]));
        if (c && !refs.some((x) => x.url === c.url)) refs.push(c);
      }
      const visible = piece
        .replace(/\u0001\d+\u0002|\u0003/g, "")
        .replace(/ +([,.;:)])/g, "$1")
        .replace(/\(\s*[,;]?\s*\)/g, "")
        .replace(/ {2,}/g, " ")
        .trim();
      if (visible.length === 0) continue;
      sentences.push({
        text: visible,
        heading: path.filter(Boolean).join(" / "),
        list,
        paragraph,
        refs,
        tagged: piece.includes(TAGGED),
      });
    }
  }

  return {
    sentences,
    shortDescription: sd ? sd[1].trim() : "",
    livingPerson,
    disputed,
    updateBanner,
    sources: contents.filter((c): c is CitedSource => c !== null),
  };
}
