// ABOUTME: Reads a page's data tables as rows of cells, picks rows that could settle a claim, and checks quoted rows.
// ABOUTME: A quoted row must be a run of whole neighbouring cells of one row, each word for word as on the page.
import { Parser } from "htmlparser2";
import { normalizeForVerbatim } from "../research/normalize";
import { prepareClaim, sentenceStems } from "./evidence";
import type { ClaimToSettle } from "./passages";

export interface PageTable {
  header: string[];
  rows: string[][];
}

export const CELL_BREAK = " | ";
const MAX_ROWS = 20_000;
const MAX_CELL_CHARS = 200;
const MAX_CELLS = 30;

const tidy = (s: string) => normalizeForVerbatim(s).replace(/\s+/g, " ").trim();
const hidden = (a: Record<string, string>) => "hidden" in a || a["aria-hidden"] === "true" || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(a.style ?? "");

interface OpenTable extends PageTable { cells: string[] | null; heads: number; text: string | null; hiddenRow: boolean }

export function tablesOf(html: string): PageTable[] {
  const out: PageTable[] = [];
  const stack: OpenTable[] = [];
  let skip = 0;
  let count = 0;
  const top = () => stack[stack.length - 1];
  const endCell = (t: OpenTable) => {
    if (t.text === null) return;
    t.cells?.push(tidy(t.text).slice(0, MAX_CELL_CHARS));
    t.text = null;
  };
  const endRow = (t: OpenTable) => {
    endCell(t);
    const cells = t.cells;
    t.cells = null;
    if (!cells || t.hiddenRow || cells.length < 2 || cells.length > MAX_CELLS || cells.every((c) => !c) || ++count > MAX_ROWS) return;
    if (t.heads === cells.length && t.header.length === 0 && t.rows.length === 0) t.header = cells;
    else t.rows.push(cells);
  };
  const parser = new Parser({
    onopentag(name, attrs) {
      if (skip > 0 || name === "script" || name === "style" || (name !== "tr" && hidden(attrs))) { skip++; return; }
      if (name === "table") { stack.push({ header: [], rows: [], cells: null, heads: 0, text: null, hiddenRow: false }); return; }
      const t = top();
      if (!t) return;
      if (name === "tr") { endRow(t); t.cells = []; t.heads = 0; t.hiddenRow = hidden(attrs); }
      else if (name === "td" || name === "th") { endCell(t); t.cells ??= []; if (name === "th") t.heads++; t.text = ""; }
      else if (t.text !== null) t.text += /^(?:a|b|i|em|strong|span|small|sup|sub|abbr|u|time|font)$/.test(name) ? "" : " ";
    },
    ontext(s) {
      const t = top();
      if (skip === 0 && t && t.text !== null && t.text.length < 2000) t.text += s;
    },
    onclosetag(name) {
      if (skip > 0) { skip--; return; }
      const t = top();
      if (!t) return;
      if (name === "td" || name === "th") endCell(t);
      else if (name === "tr") endRow(t);
      else if (name === "table") {
        endRow(t);
        stack.pop();
        if (t.rows.length > 0) out.push({ header: t.header, rows: t.rows });
      }
    },
  });
  parser.write(html);
  parser.end();
  return out;
}

export function evaluateRowQuote(tables: PageTable[], quote: string): { result: "matched" | "quote_not_found"; header: string[] } {
  const wanted = quote.split(CELL_BREAK).map(tidy);
  if (wanted.length >= 2) {
    for (const { header, rows } of tables) for (const row of rows) {
      for (let at = 0; at + wanted.length <= row.length; at++) {
        if (wanted.every((w, i) => row[at + i] === w)) return { result: "matched", header };
      }
    }
  }
  return { result: "quote_not_found", header: [] };
}

export function findRows(claim: ClaimToSettle, tables: PageTable[], limit = 3): { header: string[]; row: string[] }[] {
  const { dueYear, terms } = prepareClaim(claim);
  const name = tidy(claim.title.replace(/\s*\(.*$/, "").split(",")[0]).toLowerCase();
  const newest = claim.plan ? dueYear : dueYear + 1;
  const scored: { header: string[]; row: string[]; score: number; at: number }[] = [];
  const later = (s: string) => (s.match(/\b(?:19|20)\d\d\b/g) ?? []).some((y) => Number(y) >= newest && Number(y) <= dueYear + 60);
  let at = 0;
  for (const { header, rows } of tables) {
    const head = header.join(" ");
    const headLater = later(head);
    for (const row of rows) {
      at++;
      const text = row.join(" ");
      if (text.length > 600 || !/\d/.test(text)) continue;
      const named = row.some((c) => c.toLowerCase() === name) ? 3 : row.some((c) => c.toLowerCase().includes(name)) ? 1.5 : 0;
      const words = sentenceStems(`${head} ${text}`);
      let shared = 0;
      for (const t of terms) if (words.has(t)) shared++;
      const rowLater = later(text);
      if (named === 0 && !(rowLater && shared > 0) && shared < 2) continue;
      const score = named + Math.min(shared, 3) + (rowLater ? 2.5 : headLater ? 2 : 0);
      if (score >= 2.5) scored.push({ header, row, score, at });
    }
  }
  return scored.sort((a, b) => b.score - a.score || a.at - b.at).slice(0, limit).map(({ header, row }) => ({ header, row }));
}
