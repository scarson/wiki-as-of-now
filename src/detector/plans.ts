// ABOUTME: Finds plans and predictions whose stated date has passed and that the sentence itself leaves open.
// ABOUTME: Deterministic grammar rules — tense of the cue, the date it governs, and whether an outcome follows.
import { findDates, hasPassed, type CalendarDate } from "./dates";

export interface PlanFinding {
  /** "open": still written as the future. "past": written as a past plan with no outcome given. */
  tense: "open" | "past";
  cue: string;
  date: CalendarDate;
  /** Which rule fired, for audits. */
  rule: string;
}

type CueTense = "will" | "present" | "past" | "bare" | "aspiration";
interface Cue {
  tense: CueTense;
  text: string;
  start: number;
  /** Where the planned event starts, just after the cue. */
  at: number;
}

const ADVERBS = String.raw`(?:(?:now|currently|also|still|both|all|tentatively|provisionally|officially|initially|originally|widely|not|already|again|reportedly|likely|generally|further|previously|formerly|later|then|first|therefore|thus|once|only|eventually|next|\w+ly)\s+)*`;
const PARTICIPLE = String.raw`(?:expected|scheduled|planned|slated|due|anticipated|projected|intended|set|hoped|aimed|poised|estimated|targeted|proposed|to be (?:completed|finished|opened|released|launched|built|held|constructed|delivered|installed|published|demolished|replaced|introduced|commissioned))`;
const PLAN_PHRASE = new RegExp(
  String.raw`(?:\b(is|are|am|was|were|been|being|be|remains?)\s+(?:there\s+)?|(\w+['’]s)\s+)?${ADVERBS}\b(${PARTICIPLE})(?:\s+(to|for|by|in|on|around|from|at|during|between|before|sometime)\b|(?=\s*[,)]?\s*(?:early|mid|late|spring|summer|autumn|fall|winter|Q[1-4]|\d)))`,
  "gi"
);

const NOUN_BEFORE_WILL = /(?:^|[\s("“])(?:a|an|[Hh]is|[Hh]er|[Tt]heir|[Mm]y|[Yy]our|[Oo]ur|[Ii]ts|[Tt]he|own|last|free|good|ill|political|living|of|against|at|by|new|strong|sheer|iron|\w+['’]s)\s+$/;
const NOUN_AFTER_WILL = /^\s*(?:and testament|was|were|is|had|has|dated|of|by|erupted|to|i\.am)\b|^\.i/i;
const TIMELESS_WILL = /^\s+(?:\w+ly\s+)?(?:be (?:\w+ly )?remembered|neither|automatically|not automatically|always|never|often|usually|typically|generally|sometimes|continue to be remembered)\b/i;

const RESOLVED =
  /\b(cancel+ed|cancel+ation|cancel+ing|postpon\w+|delay(?:ed|s)?|reschedul\w+|never\b|instead\b|withdr[ae]w\w*|end(?:ed)? up|push(?:ed|ing) back|moved (?:back|forward|up|to)|shelved|scrapped|abandoned|pulled out|did(?:n['’]t| not)|could(?:n['’]t| not)|fail(?:ed|ing)?|fell through|dropped|halted|suspended|declined|prevented|disrupted|before finally|nothing came|was reduced|was changed|br(?:ought|ing) forward|(?:was|were) extended|later extended|put on hold|called off|missed|unable|materiali[sz]e|surprise|finally|died|ended\b|that is until|behind schedule|ahead of schedule|(?<!\b(?:be|been) )(?:opened|released|completed|premiered|launched|held) (?:in|on)\b)/i;
const CONTRAST = /\b(?:but|however|although|though|while|yet)\b.{0,120}\b(?:was|were|had|made|opened|saw|took|decided|sustained|due)\b/i;
const SPECULATION =
  /\b(?:(?:determin|decid|choos|select|elect|see|know|ask|question)\w*\b[^,;]{0,80}\b(?:who|which|whether|what)\b[^,;]*$|raised the possibility|alleg\w+ that|or (?:he|she|they)\s*$|the first time\b[^,;]* that\b[^,;]*$)/i;
const REPORTED =
  /\b(?:pray(?:s|ed)? that|warn(?:s|ed)? (?:\w+ )?that|insist(?:s|ed)? that|suggest(?:s|ed)? that|believ(?:es|ed) that|fear(?:s|ed)? that|argu(?:es|ed) that|vow(?:s|ed) that|principle that|decided that|told(?: \w+)? that|says(?: that)?|threaten\w*|if)\b/i;
/** Verbs that make "will" or "plans to" a report of what was said at the time. */
const PAST_REPORT = /\b(?:was|were|had|did|began|said|made|became|won|told|wrote|gave|led|\w{3,}ed)\b/i;
const ANNOUNCEMENT = /\b(?:announced|revealed|confirmed|proposed|unveiled|approved|agreed|decided|signed|stated|said|reported)\b/i;

const ANNOUNCEMENT_FRAME =
  /^\W*(?:(?:Then|Later|However|Subsequently|Also),? )?(?:On|In|By|During|At)\b[^;]*\b(?:announced|revealed|confirmed|unveiled|approved|agreed|decided|signed|stated|said|reported|warned|told|declared|predicted|published)\b/i;
/** "X announced that it will…" reports what was said, not what is so. */
const REPORTED_SPEECH = /(?<!\b(?:has|have) (?:\w+ )?)\b(?:announced|revealed|confirmed|stated|said|reported|declared|predicted|estimated|promised|pledged|indicated|claimed|notified|informed|told)\b(?! by\b)[^;]{0,140}$/i;
const PRESENT_VERB = /\b(?:is|are|am|has|have|will|currently|now|being|includes?|operates?|plans?)\b/i;
const PAST_VERB =
  /\b(?:was|would|were|had|did|came|took|went|began|announced|signed|recorded|released|made|became|returned|introduced|won|said|stated|approved|started|received|acquired|\w{3,}ed)\b/i;

/**
 * Quotations are someone's words at the time and quoted titles are names: blank both, keeping offsets.
 * A quotation that runs on past the sentence is blanked to the end.
 */
export function blankQuotations(s: string): string {
  const closed = s.replace(/["“][^"“”]*["”]|«[^»]*»|\((?:meaning|lit\.|literally|translat)[^)]*\)/g, (q) => " ".repeat(q.length));
  const open = closed.search(/(?:^|[\s(:])["“](?=\S)/);
  if (open >= 0) return closed.slice(0, open) + " ".repeat(closed.length - open);
  const close = closed.search(/["”](?=[\s.,]|$)/);
  return close >= 0 ? " ".repeat(close + 1) + closed.slice(close + 1) : closed;
}

/** A date that only says when something started, was made or was compared is background, not a deadline. */
function isBackground(text: string, d: CalendarDate, cues: Cue[]): boolean {
  const before = text.slice(Math.max(0, d.start - 60), d.start);
  if (/\b(?:since|after|following|despite|did in|style of|dated|as (?:it|they|he|she) did in|than in|like in|prior to|earlier in|back in|unlike in)\s+(?:the\s+)?(?:\w+\s+){0,2}$/i.test(before)) return true;
  const openParen = text.lastIndexOf("(", d.start);
  if (openParen >= 0 && text.indexOf(")", openParen) > d.start && !cues.some((c) => c.start > openParen && c.start < d.stop + 40)) return true;
  // "…, and in 2019 the top level was renovated": the date opens a clause told in the past.
  if (/(?:^|[,.;)]\s+|\b(?:and|so|but)\s+)(?:in|on|by|during)\s+$/i.test(before) && /^,?\s[^,;.]{0,60}?\b(?:was|were|had|did|remained|continued|began|became|took|came|won|made|opened)\b/i.test(text.slice(d.stop)) && !cues.some((c) => c.start >= d.stop && c.start < d.stop + 60)) return true;
  if (cues.some((c) => c.at <= d.start)) {
    if (/\b(?:began|took place|became|came|went|fell|rose|grew)\s+(?:in|on|by|during|around)\s+(?:the\s+)?$/i.test(before)) return true;
    const nearest = cues.filter((c) => c.at <= d.start).pop() as Cue;
    // "The rest (except the shop, which will become a depot) was torn down in 2011."
    if (nearest.tense !== "past" && /\b(?:was|were|had|did)\b/i.test(text.slice(nearest.at, d.start))) return true;
    // After the plan is mentioned, a finished event keeps its own date: ", which opened in 2025", "following the sale in 2016".
    if (/(?:,|\b(?:which|that|who|was|were|had|has|have|also|first|and))\s+(?:\w+ly\s+)?(?!schedul|expect|plann|slat|anticipat|project|intend|hoped|target|propos|estimat)(?:\w{2,}ed|built|begun|began|won|held|took|became|left|sold|came)\s+(?:\w+\s+){0,3}(?:in|on|by|during|from|between|around|until|at)\s+(?:the\s+)?$/i.test(before) && !/\bbe\s+(?:\w+ly\s+)?\w+ed\s+(?:\w+\s+){0,3}(?:in|on|by|during|from|between|around|until|at)\s+(?:the\s+)?$/i.test(before)) return true;
    return /\b(?:following|after|since|despite|because of|owing to|unlike|based on)\s+[^,;]{1,55}\s(?:in|on|of)\s+(?:the\s+)?$/i.test(before);
  }
  // Before the plan is mentioned, "founded in 2012" or "(2012)" describes the subject.
  if (/\b(?!schedul|expect|plann|slat|anticipat|project|intend)\w{2,}(?:ed|built|begun|began|won|made|born|held|came|took|became|left|sold)\s+(?:\w+\s+){0,3}(?:in|on|by|during|from|between|around|of|for|until|at)\s+(?:the\s+)?$/i.test(before) && !/^\W*$/.test(before)) return true;
  return false;
}

/** "Ordinance, 2011" and "Mirage 2000" are names; a bare year is a time only behind a preposition or determiner. */
function isNamePart(text: string, d: CalendarDate): boolean {
  if (d.precision !== "year") return false;
  return !/\b(?:in|by|during|until|till|before|from|around|for|of|to|through|throughout|at|on|and|or|between|year|season|circa|about|approximately|fiscal|FY|the|its|their|his|her|this|sometime|as early as|as late as)\s+$|['’]s\s+$|[(–—:]\s*$|^\s*$/i.test(text.slice(Math.max(0, d.start - 20), d.start));
}

function findCues(s: string): Cue[] {
  const out: Cue[] = [];
  for (const m of s.matchAll(/\b(?:will|shall)\b/g)) {
    const before = s.slice(0, m.index);
    const after = s.slice(m.index + m[0].length);
    if (/[-+]$/.test(before) || NOUN_AFTER_WILL.test(after) || NOUN_BEFORE_WILL.test(before) || !/^\s+[a-z]/.test(after)) continue;
    if (TIMELESS_WILL.test(after)) continue;
    out.push({ tense: "will", text: m[0], start: m.index, at: m.index + m[0].length });
  }
  for (const m of s.matchAll(PLAN_PHRASE)) {
    const [whole, auxiliary, contraction, participle, link] = m;
    const word = participle.toLowerCase();
    const after = s.slice(m.index + whole.length);
    if (/^(?:due|set|intended|hoped|aimed|estimated|proposed|targeted)$/.test(word) && !auxiliary) continue;
    // "the last work to be published" and "called for a station to be built" name things, not plans.
    if (/^to be /.test(word) && !auxiliary && !/[,(;]\s*$/.test(s.slice(0, m.index)) && m.index > 0) continue;
    if (/^(?:estimated|proposed)$/.test(word) && !/^\s+(?:be|cost|open|start|begin|finish|complete|take|reach|run)\b/.test(after)) continue;
    if (word === "set" && !/^(?:to|for)$/i.test(link ?? "")) continue;
    if (word === "due" && link === "to" && (/^\s+(?:the|a|an|its|his|her|their|covid\S*|failure|lack|\w+ing|financial|concerns)\b/i.test(after) || !/^\s+[a-z]+\b/.test(after))) continue;
    if (!auxiliary && link?.toLowerCase() === "by" && !/^\s+(?:the (?:end|start|beginning|middle|summer|spring|fall|autumn|winter|first|second|third|fourth|last)|early|mid|late|spring|summer|autumn|fall|winter|Q[1-4]|\d|(?:January|February|March|April|May|June|July|August|September|October|November|December)\b)/i.test(after)) continue;
    // "the scheduled 22 January elections" uses the word as an adjective.
    if (!auxiliary && !link && /\b(?:the|a|an|its|their|his|her|\d+)\s+(?:\w+\s+)?$/i.test(s.slice(0, m.index + (whole.length - participle.length)).slice(-24))) continue;
    const aux = (auxiliary ?? "").toLowerCase();
    const lead = s.slice(Math.max(0, m.index - 25), m.index);
    let tense: CueTense;
    if (/^(?:is|are|am|remains?)$/.test(aux) || /^(?:it|he|she|that|there)['’]s$/i.test(contraction ?? "")) tense = "present";
    else if (/^(?:was|were|be|being)$/.test(aux)) tense = "past";
    else if (aux === "been") tense = /\b(?:has|have)\s+(?:\w+\s+)?$/i.test(lead) ? "present" : "past";
    else if (/\b(?:originally|initially|previously|formerly)\b/i.test(whole)) tense = "past";
    else if (/\bhad\s+(?:\w+\s+)?$/i.test(lead)) tense = "past";
    // "X planned to do Y" is a past verb; ", planned to open" is a reduced clause.
    else if (/^(?:planned|expected|hoped|anticipated|intended)$/.test(word) && /^(?:to|that)$/i.test(link ?? "") && !/^\s+be\b/.test(after) && /[\w’'.)]\s+$/.test(s.slice(0, m.index))) tense = "past";
    else tense = "bare";
    out.push({ tense, text: whole.trim(), start: m.index, at: m.index + whole.length });
  }
  for (const m of s.matchAll(/(\S+)\s+(?:(?:also|now|still|currently|ultimately|\w+ly)\s+)*(plans|aims|intends|hopes|plan|aim|intend|hope)\s+(to|on)\b/g)) {
    const prev = m[1].toLowerCase();
    if (/^(?:with|the|of|his|her|their|its|a|announced|announcing|initial|any|no|but|to|on|had|were|for|offensive|have|made|complicates|opposition|early|reported|revealed|whose|previous|future|new|under|and|ambitious|development|expansion|similar|earlier|original|further|government|military|unveiled|detailed|several|two|long-term|has|has|about|scrapped|cancelled|abandoned|opposing|opposed|supporting|supported|backing|backed|by|in|,|project|construction|master|presented|outlined|released|submitted|filed|approved|drew|drawn|building|business|expansion|restructuring|marketing|flight|these|those|some|all|more|such|or)$/.test(prev) || /['’]s?$|[\d,)]$/.test(prev)) continue;
    if (/^(?:plan|aim|intend|hope)$/.test(m[2]) && !/^(?:they|we|i|\w+s)$/.test(prev)) continue;
    out.push({ tense: /^plans?$/.test(m[2]) ? "present" : "aspiration", text: `${m[2]} ${m[3]}`, start: m.index + m[1].length + 1, at: m.index + m[0].length });
  }
  for (const m of s.matchAll(/\b(\w+)\s+(?:(?:also|had|originally|initially|\w+ly)\s+)*(planned|expected|hoped|intended|aimed)\s+(?:to|on)\b/g)) {
    if (!/^(?:was|were|is|are|been|be|now|being)$/i.test(m[1])) out.push({ tense: "past", text: `${m[2]} to`, start: m.index, at: m.index + m[0].length });
  }
  for (const m of s.matchAll(/\b(?:(?:with|and|its|the)\s+)?(?:\w+\s+)?(?:completion|opening|launch|release|delivery|construction|service)\s+(?:is\s+)?(expected|planned|scheduled|anticipated|slated|due|targeted)\s+(?:in|by|for|on|around|during|at)\b/gi)) {
    if (!out.some((c) => Math.abs(c.at - (m.index + m[0].length)) < 4)) out.push({ tense: "bare", text: m[1], start: m.index, at: m.index + m[0].length });
  }
  return out.sort((a, b) => a.start - b.start);
}

export function findOverduePlan(sentence: string, today: string): PlanFinding | null {
  const text = blankQuotations(sentence);
  const dates = findDates(text);
  if (dates.length === 0) return null;
  const cues = findCues(text);
  let past: PlanFinding | null = null;

  for (const c of cues) {
    const targets = dates.filter((d) => !isNamePart(text, d) && !isBackground(text, d, cues));
    if (targets.length === 0) continue;
    const following = targets.filter((d) => d.start >= c.start);
    // A plan is only overdue when nothing after it points at a time still to come.
    if (following.some((d) => !hasPassed(d, today))) continue;
    const governing = following[0] ?? targets.filter((d) => d.stop <= c.start).pop();
    if (!governing || !hasPassed(governing, today)) continue;
    if (dates.some((d) => !hasPassed(d, today)) && following.length === 0) continue;
    const after = text.slice(c.at);
    const latest = Math.max(...dates.map((d) => d.year));
    if (c.tense === "aspiration" && !/\b(?:by|before|until|in|from) (?:\w+ ){0,3}20\d\d/.test(after)) continue;

    if (c.tense === "will" || c.tense === "present" || c.tense === "aspiration") {
      if (latest < 2000) continue;
      const clause = text.slice(0, c.start).split(/[;]|\.\s/).pop() ?? "";
      if (c.tense === "will" && (REPORTED.test(clause.slice(-45)) || SPECULATION.test(clause))) continue;
      if (/\bdelay(?:ed)? (?:with|until|to)\b/i.test(text) && c.tense === "present") continue;
      if (/\b(?:I|we|my|our)\b/.test(text)) continue;
      if (following.length === 0) {
        // "In 2018, the arena will host…" dates the event; "In 2018, X announced it will…" dates the announcement.
        const between = text.slice(governing.stop, c.start);
        if (PAST_REPORT.test(between) || !/(?:^|[,;]\s*|\b(?:and|but|then)\s+)(?:\w+\s+)?(?:in|by|on|from|during|starting|beginning|until|for|as of|effective|before)\s+(?:the\s+)?(?:\w+\s+){0,3}$/i.test(text.slice(0, governing.start))) {
          if (ANNOUNCEMENT.test(between) && governing.year >= 2000 && !RESOLVED.test(text)) past ??= { tense: "past", cue: c.text, date: governing, rule: `reported-${c.tense}` };
          continue;
        }
        if (governing.year < 2000) continue;
        return { tense: "open", cue: c.text, date: governing, rule: `${c.tense}-dateline` };
      }
      if (governing.year < 2000) continue;
      // "On 28 March it was announced that the show will be held in October" records an announcement.
      if (ANNOUNCEMENT_FRAME.test(text.slice(0, c.start)) || REPORTED_SPEECH.test(clause)) {
        if (!RESOLVED.test(text)) past ??= { tense: "past", cue: c.text, date: governing, rule: `announced-${c.tense}` };
        continue;
      }
      return { tense: "open", cue: c.text, date: governing, rule: c.tense };
    }
    // A past plan needs its own deadline after the cue; "was estimated to be" and "was intended to" describe, not schedule.
    if (following.length === 0 || governing.year < 1950 || /\b(?:estimated|proposed|intended|aimed|hoped|projected)\b/i.test(c.text)) continue;
    if (/\b(?:not|never|no longer|due to|longer than)\b/i.test(text.slice(Math.max(0, c.start - 25), c.at)) || /\bdue\b/i.test(c.text) && /to$/i.test(c.text)) continue;
    if (RESOLVED.test(text) || CONTRAST.test(after) || /\b(?:al)?though (?:\w+ )?(?:\w+ly )?$/i.test(text.slice(0, c.start).slice(-30))) continue;
    if (c.tense === "bare") {
      const before = text.slice(0, c.start);
      // With no main verb before the cue, the verb after it sets the tense: "a march scheduled for June, he called…".
      const main = PRESENT_VERB.test(before) ? before : before + text.slice(governing.stop);
      if (governing.year >= 2000 && PRESENT_VERB.test(before) && !PAST_VERB.test(main)) {
        return { tense: "open", cue: c.text, date: governing, rule: "bare" };
      }
      past ??= { tense: "past", cue: c.text, date: governing, rule: "bare-past" };
    } else past ??= { tense: "past", cue: c.text, date: governing, rule: "past" };
  }
  return past;
}

const TOLD = /\b(?:was|were|had|did|would|began|became|won|took|came|went)\b/i;

/**
 * An open plan with no date of its own, for articles whose title dates the event they describe.
 * Null when the sentence points past today, reports speech, or already tells what happened.
 */
export function findUndatedPlan(sentence: string, today: string): { cue: string; rule: string } | null {
  const text = blankQuotations(sentence);
  if (/\b(?:I|we|my|our)\b/.test(text) || RESOLVED.test(text) || TOLD.test(text)) return null;
  if (findDates(text).some((d) => !hasPassed(d, today))) return null;
  for (const c of findCues(text)) {
    if (c.tense !== "will" && c.tense !== "present") continue;
    const clause = text.slice(0, c.start).split(/[;]|\.\s/).pop() ?? "";
    if (REPORTED.test(clause.slice(-45)) || SPECULATION.test(clause) || REPORTED_SPEECH.test(clause)) continue;
    return { cue: c.text, rule: `${c.tense}-event` };
  }
  return null;
}
