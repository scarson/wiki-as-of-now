// ABOUTME: Settles old census and commune figures from official statistics files: same place, same measure, later value.
// ABOUTME: Deterministic; a US place must also carry the claim's own old value in the official record, so namesakes never pass.

export interface FigureClaim {
  title: string;
  sentence: string;
  due: string;
  lead: string;
  shortDescription: string;
}

/** Cells of one official record, with the column each one stands in. */
export interface OfficialRecord {
  columns: string[];
  cells: string[];
}

export interface FigureTable {
  header: string[];
  rows: string[][];
}

export function parseDelimited(text: string, separator = ","): FigureTable {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r" && c !== "\uFEFF") cell += c;
  }
  if (cell || row.length > 0) { row.push(cell); rows.push(row); }
  const [header = [], ...body] = rows;
  return { header, rows: body.filter((r) => r.length > 1) };
}

/** True when some row holds every cell, each in its named column. */
export function cellsMatch(table: FigureTable, columns: string[], cells: string[]): boolean {
  const at = columns.map((c) => table.header.indexOf(c));
  return !at.includes(-1) && table.rows.some((r) => at.every((i, k) => r[i] === cells[k]));
}

const number = (s: string) => Number(s.replace(/,/g, ""));

/** The headcount a sentence states for a whole place, or null when it states another measure. */
export function statedPopulation(sentence: string, year?: number): number | null {
  const byYear = [...sentence.matchAll(/\bpopulation (?:as of|in) (\d{4}) was (\d[\d,]*)\b(?!\s*%|\.\d)/gi)];
  if (byYear.length > 0) {
    const own = byYear.find((m) => Number(m[1]) === year);
    return own ? number(own[2]) : null;
  }
  const m = /\bthere (?:were|was|are) (?:a total of )?(\d[\d,]*) (?:people|residents|inhabitants)\b/i.exec(sentence)
    ?? /\b(?:has|had|with) (?:about |around |approximately |some )?(\d[\d,]*) (?:people|residents|inhabitants)\b/i.exec(sentence)
    ?? /\bpopulation (?:\((?:as of|at)[^)]{0,40}\) |of the (?:CDP|village|town|city|municipality|settlement|community) )?(?:was|is|of|stood at|totall?ed)(?: about| around)? (\d[\d,]*)\b(?!\s*%|\.\d)/i.exec(sentence);
  return m ? number(m[1]) : null;
}

const OTHER_FIGURES = [/\d[\d,]* (?:private )?households\b/i, /\d[\d,]* (?:housing|dwelling) units\b/i, /\d[\d,]* families\b/i, /\d[\d,]* businesses\b/i, /\b(?:people|residents|inhabitants)\b/i, /\baverage of [\d.]+/i, /\bdensity\b/i];

/** True when a sentence dates several measures, so one official figure answers only part of it. Area does not change and is left out. */
export function hasFurtherFigures(sentence: string): boolean {
  const shares = [...sentence.matchAll(/\d%/g)].length;
  if (/\d% male\b.*\d% female\b/i.test(sentence)) return shares > 2;
  if (shares > 1) return true;
  const measures = OTHER_FIGURES.filter((r) => r.test(sentence)).length;
  return measures > 1 || (shares === 1 && statedPopulation(sentence) !== null) || (measures === 1 && /\bpopulation (?:was|of)\b/i.test(sentence) && !/\b(?:people|residents|inhabitants)\b/i.test(sentence));
}

const US_TYPE = /\s+(?:charter township|township|town|city|village|borough|plantation|municipality|unorganized territory)$/i;
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\bst\.?\s/g, "saint ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

interface UsRow { id: string; base: string; township: boolean; county: string; population: number }

export class UsPlaces {
  private readonly in2000 = new Map<string, UsRow[]>();
  private readonly in2010 = new Map<string, UsRow[]>();
  private readonly newest = new Map<string, string[]>();
  private readonly newestAt: number[];
  private readonly columns: string[];

  constructor(counts2000: FigureTable, counts2010: FigureTable, estimates: FigureTable) {
    this.index(counts2000, "ESTIMATESBASE2000", this.in2000);
    this.index(counts2010, "CENSUS2010POP", this.in2010);
    const last = estimates.header.filter((h) => /^POPESTIMATE\d{4}$/.test(h)).sort().pop() ?? "";
    this.columns = ["NAME", "STNAME", last];
    this.newestAt = this.columns.map((c) => estimates.header.indexOf(c));
    const id = this.identity(estimates);
    for (const r of estimates.rows) this.newest.set(id(r), r);
  }

  private identity(t: FigureTable) {
    const at = ["SUMLEV", "STATE", "COUNTY", "PLACE", "COUSUB"].map((c) => t.header.indexOf(c));
    return (r: string[]) => at.map((i) => r[i]).join("-");
  }

  private index(t: FigureTable, valueColumn: string, into: Map<string, UsRow[]>) {
    const col = (c: string) => t.header.indexOf(c);
    const [level, state, county, name, stateName, value] = ["SUMLEV", "STATE", "COUNTY", "NAME", "STNAME", valueColumn].map(col);
    const id = this.identity(t);
    const counties = new Map(t.rows.filter((r) => r[level] === "050").map((r) => [`${r[state]}-${r[county]}`, fold(r[name].replace(/ (?:County|Parish|Borough|Census Area)$/i, ""))]));
    for (const r of t.rows) {
      if (r[level] !== "061" && r[level] !== "162") continue;
      const base = fold(r[name].replace(US_TYPE, ""));
      const key = `${base}|${fold(r[stateName])}`;
      const row = { id: id(r), base, township: /township$/i.test(r[name]), county: counties.get(`${r[state]}-${r[county]}`) ?? "", population: Number(r[value]) };
      (into.get(key) ?? into.set(key, []).get(key)!).push(row);
    }
  }

  settle(c: FigureClaim): OfficialRecord | null {
    const year = Number(c.due.slice(0, 4));
    const index = year === 2000 ? this.in2000 : year === 2010 ? this.in2010 : null;
    if (!index || !/\bcensus\b/i.test(c.sentence)) return null;
    const stated = statedPopulation(c.sentence);
    if (stated === null) return null;
    const parts = c.title.replace(/\s*\([^)]*\)/g, "").split(/,\s*/);
    if (parts.length < 2) return null;
    const township = /\btownship$/i.test(parts[0]);
    const base = fold(parts[0].replace(/\s+(?:charter\s+)?township$/i, ""));
    const county = parts.length > 2 ? fold(parts[1].replace(/ (?:County|Parish)$/i, "")) : "";
    // The 2000 file carries later corrections of the count, so small differences are still the same place.
    const slack = year === 2000 ? Math.max(2, stated * 0.01) : 0;
    const same = (index.get(`${base}|${fold(parts[parts.length - 1])}`) ?? []).filter((r) =>
      Math.abs(r.population - stated) <= slack && (!township || r.township) && (!county || !r.county || r.county === county));
    if (same.length !== 1) return null;
    const now = this.newest.get(same[0].id);
    if (!now) return null;
    return { columns: this.columns, cells: this.newestAt.map((i) => now[i]) };
  }
}

export type SwissMeasure = "population" | "sexes" | "foreigners" | "young" | "working" | "old" | "households" | "employed" | "primary" | "secondary" | "tertiary" | "building";

const SWISS_CLAIMS: [SwissMeasure, RegExp][] = [
  ["primary", /people employed in the primary economic sector/i],
  ["secondary", /people (?:were )?employed in the secondary sector/i],
  ["tertiary", /people (?:were )?employed in the tertiary sector/i],
  ["employed", /there were a total of [\d,]+ people employed in the municipality/i],
  ["foreigners", /\d% of the population (?:are|were|was|is) (?:made up of )?(?:resident )?foreign nationals/i],
  ["sexes", /^As of [^,]{4,25},? the (?:gender distribution of the )?population was [\d.]+% male and [\d.]+% female/i],
  ["building", /construction rate of new housing units was/i],
  ["households", /there were [\d,]+ private households/i],
  ["young", /children and teenagers \(0.19 years old\) make up/i],
];
/** Newest year in the commune file; a claim must be clearly older to be settled by it. */
const SWISS_FILE_YEAR = 2018;
const CANTONS: Record<string, string> = { aargau: "AG", bern: "BE", "basel landschaft": "BL", fribourg: "FR", geneva: "GE", glarus: "GL", graubunden: "GR", grisons: "GR", jura: "JU", lucerne: "LU", neuchatel: "NE", nidwalden: "NW", obwalden: "OW", schaffhausen: "SH", schwyz: "SZ", solothurn: "SO", "st gallen": "SG", "saint gallen": "SG", ticino: "TI", thurgau: "TG", uri: "UR", vaud: "VD", valais: "VS", zug: "ZG", zurich: "ZH" };

export class SwissCommunes {
  private readonly byName = new Map<string, string[]>();
  private readonly header: string[];

  /** `table` starts with its header row; `at` names the column of each measure. Column 1 is the commune's name. */
  constructor(table: string[][], private readonly at: Partial<Record<SwissMeasure, number | number[]>>, private readonly fileYear = SWISS_FILE_YEAR) {
    this.header = table[0];
    for (const r of table.slice(1)) this.byName.set(r[1], r);
  }

  settle(c: FigureClaim): OfficialRecord | null {
    if (!/\bSwitzerland\b|\bSwiss\b/.test(c.lead + c.shortDescription) || Number(c.due.slice(0, 4)) >= this.fileYear - 3) return null;
    const measure = SWISS_CLAIMS.find(([, r]) => r.test(c.sentence))?.[0] ?? (statedPopulation(c.sentence) !== null && /\bpopulation\b|\binhabitants\b/.test(c.sentence) && !/\b(?:working|sector|speaks?|households?)\b/.test(c.sentence) ? "population" : null);
    const column = measure ? this.at[measure] : undefined;
    if (column === undefined) return null;
    const [name, region = ""] = c.title.replace(/\s*\(([^)]*)\)$/, ", $1").split(/,\s*/);
    const canton = CANTONS[fold(region)];
    const row = (canton && this.byName.get(`${name} (${canton})`)) || this.byName.get(name);
    const shown = [1, column].flat();
    if (!row || shown.some((i) => !row[i])) return null;
    return { columns: shown.map((i) => this.header[i]), cells: shown.map((i) => row[i]) };
  }
}

export interface RegisterPlace {
  name: string;
  /** Larger places it belongs to; one of them must be named by the article. */
  regions: string[];
  cells: string[];
  value: number;
  /** Earlier official values by year, where the file has them. */
  old: Record<number, number>;
}

/** Without an old value to compare, a place of a very different size is taken for a namesake. */
const MAX_SIZE_RATIO = 2;

/** One country's official list of places with their newest population. */
export class PlaceRegister {
  private readonly byName = new Map<string, RegisterPlace[]>();

  constructor(places: RegisterPlace[], private readonly file: { columns: string[]; year: number }) {
    for (const p of places) {
      const key = fold(p.name);
      (this.byName.get(key) ?? this.byName.set(key, []).get(key)!).push(p);
    }
  }

  settle(c: FigureClaim): OfficialRecord | null {
    const year = Number(c.due.slice(0, 4));
    if (year > this.file.year - 2) return null;
    const stated = statedPopulation(c.sentence, year);
    if (stated === null || stated === 0) return null;
    const name = fold(c.title.replace(/\s*\(.*$/, "").split(",")[0]);
    const around = ` ${fold(`${c.title} ${c.shortDescription} ${c.lead}`)} `;
    const sentence = ` ${fold(c.sentence)} `;
    const same = (this.byName.get(name) ?? []).filter((p) => {
      const old = p.old[year];
      if (old !== undefined ? old !== stated : p.value * MAX_SIZE_RATIO < stated || p.value > stated * MAX_SIZE_RATIO) return false;
      const regions = p.regions.map(fold).filter((r) => r && r !== name && !r.startsWith(`${name} `));
      if (regions.some((r) => sentence.includes(` ${r} `)) && !sentence.includes(` ${name} `)) return false;
      return regions.length === 0 || regions.some((r) => around.includes(` ${r} `));
    });
    return same.length === 1 ? { columns: this.file.columns, cells: same[0].cells } : null;
  }
}
