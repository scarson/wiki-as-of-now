// ABOUTME: Joins statements from dated revisions into one project: first promise, later promises, real outcome.
// ABOUTME: Every kept quote is re-checked word for word against the revision it came from before it is stored.
import { parseArticle } from "../../src/detector/parse";
import type { UntrustedSourceText } from "../../src/research/source-fetch";
import { evaluateQuote, MAX_QUOTE_LEN } from "../../src/research/verbatim-check";
import { monthsBetween } from "./dates";
import { readRevision, type Revision, type Statement } from "./extract";

export interface Evidence {
  revision: number;
  as_of: string;
  quote: string;
  url: string;
  where: Statement["where"];
}
export interface Dated extends Evidence {
  date: string;
  precision: Statement["precision"];
  via: Statement["via"];
}
export interface WikiProject {
  title: string;
  /** Oldest revision read and the last one read before the first promise, which bound when the promise appeared. */
  history_from: string;
  silent_until: string | null;
  /** Set when the article was created after the project opened, so it can hold no promise. */
  page_started_after?: true;
  promises: Dated[];
  first_promise: string | null;
  outcome: "opened" | "cancelled" | "unfinished" | "conflict";
  outcome_date: string | null;
  outcome_evidence: (Evidence & { precision: Statement["precision"] }) | null;
  months_late: number | null;
}

export const revisionUrl = (id: number) => `https://en.wikipedia.org/w/index.php?oldid=${id}`;

/** Trims a long sentence to a pointer-length window that keeps whole words. */
export function pointerQuote(quote: string, around: string | null): string {
  if ([...quote].length <= MAX_QUOTE_LEN) return quote;
  const at = around ? Math.max(0, quote.indexOf(around)) : 0;
  const from = Math.max(0, at - 200);
  const cut = quote.slice(from, from + MAX_QUOTE_LEN - 10);
  return cut.slice(from === 0 ? 0 : cut.indexOf(" ") + 1, cut.lastIndexOf(" "));
}

function pageText(title: string, rev: Revision, where: Statement["where"]): UntrustedSourceText {
  if (where === "infobox") return rev.wikitext as UntrustedSourceText;
  const a = parseArticle({ title, revisionId: rev.id, wikitext: rev.wikitext });
  return a.sections.map(s => s.sentences.map(x => x.text).join("\n")).join("\n") as UntrustedSourceText;
}

function evidence(title: string, rev: Revision, s: Statement): Evidence | null {
  const quote = pointerQuote(s.quote.replace(/\s*\n\s*/g, " "), s.month?.slice(0, 4) ?? null);
  if (evaluateQuote(pageText(title, rev, s.where), quote) !== "matched") return null;
  return { revision: rev.id, as_of: rev.timestamp.slice(0, 10), quote, url: revisionUrl(rev.id), where: s.where };
}

const RANK: Record<string, number> = { day: 0, month: 1, quarter: 2, season: 3, part: 4, year: 5 };

/** The most precise statement, infobox first on ties. */
function best(all: Statement[]): Statement | undefined {
  return [...all].sort((a, b) => RANK[a.precision ?? "year"] - RANK[b.precision ?? "year"] || Number(a.where === "text") - Number(b.where === "text"))[0];
}

/** Two dates agree when they are within two months, or in the same year if either only names a year. */
function agree(a: Statement, b: Statement): boolean {
  if (!a.month || !b.month) return true;
  if (a.precision === "year" || b.precision === "year") return a.month.slice(0, 4) === b.month.slice(0, 4);
  return Math.abs(monthsBetween(a.month, b.month)) <= 2;
}

/** Later sections also date foundations, extensions and trains, so they count only when nothing better exists. */
function strongest(all: Statement[]): Statement[] {
  const front = all.filter(s => s.where === "infobox" || s.lead);
  return front.length > 0 ? front : all;
}

export function buildProject(title: string, revisions: Revision[]): WikiProject {
  const revs = [...revisions].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const read = revs.map(rev => ({ rev, statements: readRevision(title, rev) }));
  const project: WikiProject = {
    title, history_from: revs[0].timestamp.slice(0, 10), silent_until: null, promises: [], first_promise: null,
    outcome: "unfinished", outcome_date: null, outcome_evidence: null, months_late: null,
  };

  // The newest revision decides the outcome; it has had the longest to be corrected.
  const last = read[read.length - 1];
  const opened = strongest(last.statements.filter(s => s.type === "opened"));
  const cancelled = last.statements.find(s => s.type === "cancelled");
  const chosen = best(opened);
  if (chosen) {
    project.outcome = opened.every(s => agree(s, chosen)) ? "opened" : "conflict";
    project.outcome_date = chosen.month;
  } else if (cancelled) {
    project.outcome = "cancelled";
    project.outcome_date = cancelled.month;
  }
  const said = chosen ?? cancelled;
  if (said) {
    const e = evidence(title, last.rev, said);
    project.outcome_evidence = e && { ...e, precision: said.precision };
    if (!e) project.outcome = "unfinished";
  }

  for (const { rev, statements } of read) {
    const day = rev.timestamp.slice(0, 10);
    if (project.outcome === "opened" && project.outcome_date && day.slice(0, 7) > project.outcome_date) break;
    const p = best(statements.filter(s => s.type === "promise"));
    const e = p && evidence(title, rev, p);
    if (!p || !e || !p.month) {
      if (project.promises.length === 0) project.silent_until = day;
      continue;
    }
    const previous = project.promises[project.promises.length - 1];
    if (previous?.date === p.month) continue;
    project.promises.push({ ...e, date: p.month, precision: p.precision, via: p.via });
  }
  project.first_promise = project.promises[0]?.date ?? null;
  if (project.outcome === "opened" && project.first_promise && project.outcome_date) {
    project.months_late = monthsBetween(project.first_promise, project.outcome_date);
  }
  return project;
}
