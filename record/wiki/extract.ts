// ABOUTME: Reads one dated revision of an article and returns its opening promises, real opening and cancellation.
// ABOUTME: Deterministic and LLM-free; reuses the stale-claim detector and only accepts sentences about the subject.
import { detectStaleClaims } from "../../src/detector/detect";
import { parseArticle } from "../../src/detector/parse";
import type { ParsedArticle } from "../../src/domain/types";
import { findDates, monthNumber, type FoundDate, type Precision } from "./dates";

export interface Revision {
  id: number;
  timestamp: string;
  wikitext: string;
}

export interface Statement {
  type: "promise" | "opened" | "cancelled";
  month: string | null;
  precision: Precision | null;
  /** Exact text: an article sentence, or the infobox line as written. */
  quote: string;
  where: "infobox" | "text";
  /** True for a sentence in the article's introduction. */
  lead?: boolean;
  /** Which reader found it; "detector" means the shipped stale-claim detector flagged the sentence. */
  via: "infobox" | "detector" | "phrase";
}

/** Infobox fields that hold the opening, completion, launch or entry into service. */
const OPENING_FIELD =
  /^(?:opened|open|opening|opening[_ ]?date|date[_ ]?opened|opened[_ ]?date|open[_ ]?date|completion[_ ]?date|completed|completed[_ ]?date|date[_ ]?completed|est[_ ]?completion|estimated[_ ]?completion|commissioned|ps[_ ]commissioned|ship[_ ]commissioned|commission[_ ]?date|dam[_ ]opening|dam[_ ]?completed|inaugurated|inauguration[_ ]?date|launch[_ ]?date|service[_ ]?entry|introduction|introduced|first[_ ]?flight|began[_ ]?operation|start[_ ]?of[_ ]?operation|operation[_ ]?began)$/i;
const COMPLETION_FIELD = /complet/i;
const STATUS_FIELD = /^(?:status|current[_ ]status|ship[_ ]status)$/i;
const PLANNED_WORD = /\b(?:expected|planned|scheduled|proposed|projected|estimated|est\.|anticipated|target|tbd|due|will)\b/i;

const FORWARD =
  /\b(?:expected|scheduled|planned|slated|due|set|projected|anticipated|targeted|estimated|intended|hoped|aims?|plans?|will|would|to be|to open|opening)\b/i;
const EVENT =
  /\b(?:open(?:s|ed|ing)?|complet(?:e|es|ed|ion)|finish(?:ed)?|operational|commission(?:ed|ing)?|inaugurat(?:e|ed|ion)|launch(?:ed)?|enter(?:s|ed|ing)?(?: into)?(?: revenue| commercial)? (?:service|operation)|(?:begin|start|commence)s? (?:operations?|operating|service|commercial operation)|in service|ready|first flight|maiden flight)\b/i;
const OPENED =
  /(?<!-)\b(?:(?:was|were) (?:officially |formally |finally )?(?:opened|completed|inaugurated|commissioned|launched)|(?:officially |formally |finally )?opened|entered (?:revenue |commercial )?(?:service|operation)|began (?:operations?|operating|commercial operation|service)|became operational)\b/i;
const CANCELLED =
  /\b(?:(?:was|were|has been|have been|is) (?:officially |formally |later |subsequently |eventually )?(?:cancell?ed|abandoned|scrapped|shelved|terminated)|(?:cancell?ed|abandoned|never[- ]built|never[- ]completed) (?:project|proposal|plan|proposed))\b/i;
/** Words for being in use, which outrank completion when a sentence dates both. */
const IN_USE = /(?<!-)\b(?:(?:was|were) (?:officially |formally |finally )?(?:opened|inaugurated)|(?:officially |formally |finally )?opened|entered (?:revenue |commercial )?(?:service|operation)|began (?:operations?|operating|commercial operation|service)|became operational)\b/i;
/** A sentence about one part of a project is not a promise about the whole. */
const PART_OF_PROJECT =
  /\b(?:phase|stage|extension|expansion|renovat\w*|refurbish\w*|redevelop\w*|second|third|section|segment|unit \d|units|replacement|rebuilt|reopen\w*|re-open\w*|demoli\w*|construction (?:is|was|will|would|to) (?:begin|start|commence)\w*|begin construction|start(?:ing)? construction|groundbreaking|undergo(?:es)? construction|contract)\b/i;
const NEGATED = /\b(?:before the (?:entire|whole|full|rest)|ahead of schedule|before its scheduled|with (?:a|the) new [^,.;]{1,60} to open|(?:may|might|could) (?:be|open)|not (?:be )?(?:open|complet)|delayed from|originally|initially|previously|had been|was (?:to have|expected|scheduled|planned|due|supposed)|were (?:expected|scheduled|planned))\b/i;

const SUBJECT_NOUN =
  /^(?:it|the (?:\w+ ){0,2}(?:project|line|railway|station|stadium|arena|ballpark|bridge|tunnel|tower|building|skyscraper|dam|plant|power station|facility|airport|terminal|port|hospital|museum|park|mission|spacecraft|satellite|telescope|probe|rocket|ship|vessel|aircraft|system|network|highway|motorway|road|venue|complex|farm|reactor|hotel|resort|mall|pipeline|canal|metro|tramway))\b/i;

/** Splits infobox-style "| name = value" lines out of raw wikitext, one line per field. */
export function infoboxFields(wikitext: string): { name: string; value: string; line: string }[] {
  const start = wikitext.search(/\{\{\s*Infobox/i);
  if (start < 0) return [];
  const out: { name: string; value: string; line: string }[] = [];
  let depth = 0;
  for (const line of wikitext.slice(start, start + 40_000).split("\n")) {
    const eq = line.indexOf("=");
    const trimmed = line.trimStart();
    if (depth === 1 && trimmed.startsWith("|") && eq > 0) {
      out.push({ name: line.slice(line.indexOf("|") + 1, eq).trim(), value: line.slice(eq + 1).trim(), line: line.trim() });
    }
    for (let i = 0; i < line.length - 1; i++) {
      if (line[i] === "{" && line[i + 1] === "{") { depth++; i++; }
      else if (line[i] === "}" && line[i + 1] === "}") { depth--; i++; }
    }
    if (depth <= 0) break;
  }
  return out;
}

/** Turns date templates and links in a field value into plain words. */
export function plainValue(value: string): string {
  return value
    .replace(/&nbsp;/gi, " ")
    .replace(/<ref[^>/]*\/>/gi, "")
    .replace(/<ref[^>]*>[^<]*(?:<(?!\/ref>)[^<]*)*<\/ref>/gi, "")
    .replace(/<!--[^>]*-->/g, "")
    .replace(/\{\{\s*(?:start|end|launch|opening|film)?[ _-]?date(?: and age| and years ago)?\s*\|([^{}]*)\}\}/gi, (_m, body: string) => {
      const fields = body.split("|").map(p => p.trim()).filter(p => p && !p.includes("="));
      if (fields.length > 0 && !/^\d+$/.test(fields[0])) return fields.join(" ");
      const [y, mo, d] = fields.map(p => (/^\d+$/.test(p) ? Number(p) : monthNumber(p)));
      if (!y || y < 1800) return "";
      const pad = (n: number) => String(n).padStart(2, "0");
      const names = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      return mo && d ? `${y}-${pad(mo)}-${pad(d)}` : mo ? `${names[mo] ?? ""} ${y}` : String(y);
    })
    .replace(/\[\[(?:[^[\]|]*\|)?([^[\]|]*)\]\]/g, "$1")
    .replace(/'{2,}|<[^>]*>/g, " ");
}

const STOP = new Set(["the", "and", "for", "of", "in", "at", "station", "line", "project", "railway"]);

function titleWords(title: string): string[] {
  return title.replace(/\([^)]*\)/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !STOP.has(w));
}

/** Body sections mention the project in passing, so there it must open the sentence to be what opened. */
function startsWithSubject(sentence: string, title: string): boolean {
  const first = titleWords(title)[0];
  return SUBJECT_NOUN.test(sentence) || (first !== undefined && sentence.toLowerCase().slice(0, 40).includes(first));
}

function isAboutSubject(sentence: string, title: string, inLead: boolean, index: number): boolean {
  const words = titleWords(title);
  const noun = SUBJECT_NOUN.exec(sentence);
  // "The Digital Port project" names something else unless its capitalised words are in the title.
  const names = noun ? (noun[0].slice(4).match(/\p{Lu}[\p{L}\p{N}]+/gu) ?? []) : [];
  if (noun && names.every(n => title.toLowerCase().includes(n.toLowerCase()))) return true;
  const head = sentence.toLowerCase().slice(0, 120);
  const named = words.length > 0 && words.filter(w => head.includes(w)).length >= Math.ceil(words.length / 2);
  return named || (inLead && index === 0);
}

/** True when the words before the event end in "at Title": something at the project opened, not the project. */
function isInsideSubject(before: string, title: string): boolean {
  const name = title.replace(/\([^)]*\)/g, "").trim().toLowerCase();
  const head = before.trimEnd().toLowerCase();
  return head.endsWith(name) && /\b(?:at|in|inside|within|near)\s+(?:the\s+)?$/.test(head.slice(0, head.length - name.length));
}

/** The date closest after the event word, or closest before it when none follows. */
function governingDate(sentence: string, eventAt: number): FoundDate | null {
  const dates = findDates(sentence);
  const after = dates.filter(d => d.start >= eventAt);
  if (after.length > 0 && after[0].start - eventAt < 110) return after[0];
  const before = dates.filter(d => d.end <= eventAt);
  const last = before[before.length - 1];
  return last && eventAt - last.end < 60 ? last : null;
}

export function extractInfobox(rev: Revision): Statement[] {
  const now = rev.timestamp.slice(0, 7);
  const out: Statement[] = [];
  const completions = new Set<Statement>();
  for (const f of infoboxFields(rev.wikitext)) {
    if (STATUS_FIELD.test(f.name) && /\b(?:cancell?ed|abandoned|scrapped|never built)\b/i.test(f.value)) {
      out.push({ type: "cancelled", month: null, precision: null, quote: f.line, where: "infobox", via: "infobox" });
      continue;
    }
    if (!OPENING_FIELD.test(f.name)) continue;
    const value = plainValue(f.value);
    const dates = findDates(value);
    const months = new Set(dates.map(d => d.month));
    if (months.size !== 1) continue; // several dates means several units or stages: ambiguous
    const d = dates[0];
    const planned = PLANNED_WORD.test(value) || /^est/i.test(f.name);
    const promised = planned || d.month > now;
    // A year with no month cannot say whether the opening is past or to come until that year is over.
    if (!planned && d.precision === "year" && d.year === Number(now.slice(0, 4))) continue;
    const statement: Statement = { type: promised ? "promise" : "opened", month: d.month, precision: d.precision, quote: f.line, where: "infobox", via: "infobox" };
    if (COMPLETION_FIELD.test(f.name)) completions.add(statement);
    out.push(statement);
  }
  // A building is often finished before it opens, so completion counts only when no opening of the same type is given.
  return out.filter(s => !completions.has(s) || !out.some(o => o.type === s.type && !completions.has(o)));
}

export function extractText(article: ParsedArticle, timestamp: string): Statement[] {
  const now = timestamp.slice(0, 7);
  const nowYear = Number(now.slice(0, 4));
  // The detector flags sentences whose year has passed; asking it from far ahead makes every dated plan eligible.
  const flagged = new Set(detectStaleClaims(article, 2100).map(c => c.sentenceText));
  const out: Statement[] = [];
  for (const [s, section] of article.sections.entries()) {
    if (/^(?:references|see also|external links|notes|further reading|incidents|accidents)$/i.test(section.heading)) continue;
    for (const [i, { text }] of section.sentences.entries()) {
      if (text.length > 600 || !isAboutSubject(text, article.title, s === 0, i)) continue;
      const inLead = s === 0;
      if (inLead && CANCELLED.test(text)) {
        const at = text.search(CANCELLED);
        const d = governingDate(text, at);
        out.push({ type: "cancelled", month: d?.month ?? null, precision: d?.precision ?? null, quote: text, where: "text", lead: true, via: "phrase" });
        continue;
      }
      if (PART_OF_PROJECT.test(text)) continue;
      const forward = FORWARD.exec(text);
      if (forward && !NEGATED.test(text)) {
        const event = EVENT.exec(text.slice(forward.index));
        const d = event ? governingDate(text, forward.index + event.index) : null;
        if (d && d.start > forward.index && (d.month >= now || flagged.has(text)) && d.year >= nowYear - 1 && d.year <= nowYear + 40) {
          out.push({ type: "promise", month: d.month, precision: d.precision, quote: text, where: "text", via: flagged.has(text) ? "detector" : "phrase" });
          continue;
        }
      }
      const done = IN_USE.exec(text) ?? OPENED.exec(text);
      const neighbour = done && /\b(?:which|that|whose|who)\s+(?:\w+\s+)?$/i.test(text.slice(0, done.index));
      if (done && !forward && !neighbour && (inLead || startsWithSubject(text, article.title)) && !isInsideSubject(text.slice(0, done.index), article.title)) {
        const d = governingDate(text, done.index);
        if (d && d.month <= now) out.push({ type: "opened", month: d.month, precision: d.precision, quote: text, where: "text", lead: inLead, via: "phrase" });
      }
    }
  }
  return out;
}

/** Everything one revision says about when its subject will open, did open, or was cancelled. */
export function readRevision(title: string, rev: Revision): Statement[] {
  const article = parseArticle({ title, revisionId: rev.id, wikitext: rev.wikitext });
  return [...extractInfobox(rev), ...extractText(article, rev.timestamp)];
}
