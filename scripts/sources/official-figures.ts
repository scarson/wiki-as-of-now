// ABOUTME: Settles census and commune claims in bulk from official statistics files and re-checks every cell it shows.
// ABOUTME: Usage: node official-figures.mjs claims.jsonl folder-with-official-files out.jsonl
import { spawnSync } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, readFileSync } from "node:fs";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { PlaceRegister, SwissCommunes, UsPlaces, cellsMatch, parseDelimited, type FigureClaim, type FigureTable, type OfficialRecord, type RegisterPlace, type SwissMeasure } from "../../src/sources/official-figures";

const [claimsFile, dir, outFile] = process.argv.slice(2);
const CENSUS = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv";
const SWISS = "https://www.bfs.admin.ch/asset/de/je-d-21.03.01";
const csv = (f: string) => parseDelimited(readFileSync(`${dir}/${f}`, "latin1"));

/** Sheet cells as text; blanks keep their place, so columns stay aligned. */
function sheet(file: string, number = 1): string[][] {
  const part = (name: string) => spawnSync("unzip", ["-p", file, name], { maxBuffer: 1 << 28, encoding: "utf8" }).stdout;
  const plain = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const shared = [...part("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1]));
  return [...part(`xl/worksheets/sheet${number}.xml`).matchAll(/<row [^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((row) => {
    const cells: string[] = [];
    for (const c of (row[1] ?? "").matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = [...c[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const value = /<v>([\s\S]*?)<\/v>/.exec(c[3] ?? "")?.[1] ?? "";
      cells[at] = /t="s"/.test(c[2]) ? shared[Number(value)] : plain(value);
    }
    return Array.from(cells, (x) => (x ?? "").replace(/\s+/g, " ").trim());
  });
}

const estimates = csv("sub-est2025.csv");
const us = new UsPlaces(csv("sub-est00int.csv"), csv("sub-est2019_all.csv"), estimates);

const rows = sheet(`${dir}/bfs-15864450.xlsx`);
const top = rows.findIndex((r) => r[0] === "Gemeindecode");
let group = "";
const header = rows[top].map((h, i) => {
  if (/ total$/.test(h)) group = h.replace(/ total$/, "");
  const name = /^im \d\. Sektor$/.test(h) ? `${group} ${h}` : h;
  return rows[top + 1][i] ? `${name}, ${rows[top + 1][i]}` : name;
});
const column = (start: string) => header.findIndex((h) => h.startsWith(start));
const at: Record<SwissMeasure, number> = {
  population: column("Einwohner"), foreigners: column("Ausländer"), young: column("0-19"), working: column("20-64"), old: column("65 Jahre"),
  households: column("Anzahl Privathaushalte"), employed: column("Beschäftigte total"), primary: column("Beschäftigte im 1."), secondary: column("Beschäftigte im 2."),
  tertiary: column("Beschäftigte im 3."), building: column("Neu gebaute"),
};
if (Object.values(at).includes(-1)) throw new Error(`commune file has other columns: ${JSON.stringify(at)}`);
const swiss = new SwissCommunes([header, ...rows.slice(top + 2).filter((r) => r[1])], at);
const swissTable: FigureTable = { header, rows: rows.slice(top + 2) };

interface Source { table: FigureTable; url: string; title: string; site: string; published: string; about: RegExp; settle: (c: FigureClaim) => OfficialRecord | null }

/** A country's register: the rows as in the file, and how to read a place out of a row. */
function register(about: RegExp, page: Pick<Source, "url" | "title" | "site" | "published">, table: FigureTable, columns: string[], year: number, read: (row: string[], i: number) => Omit<RegisterPlace, "cells"> | null): Source {
  const at = columns.map((c) => table.header.indexOf(c));
  if (at.includes(-1)) throw new Error(`${page.site}: missing column among ${columns.join(", ")}`);
  const places = table.rows.flatMap((r, i) => {
    const p = read(r, i);
    return p && Number.isFinite(p.value) ? [{ ...p, cells: at.map((k) => r[k]) }] : [];
  });
  const list = new PlaceRegister(places, { columns, year });
  return { ...page, table, about, settle: (c) => list.settle(c) };
}

function serbia(): Source {
  const all = sheet(`${dir}/serbia/4_uporedni.xlsx`);
  const years = ["1948", "1953", "1961", "1971", "1981", "1991", "2002", "2011", "2022"];
  const header = ["Насеље", "", ...years, "", "Settlement"];
  const rows = all.slice(all.findIndex((r) => r[2] === "1948") + 1);
  const part = (r?: string[]) => r?.[12] === "Urban" || r?.[12] === "Other";
  let municipality = "";
  return register(/\bSerbia/, { url: "https://popis2022.stat.gov.rs/media/31418/4_uporedni-pregled-broja-stanovnika-1948-2022.xlsx", title: "2022 Census: comparative overview of population 1948–2022, by settlement (table)", site: "stat.gov.rs", published: "2023" },
    { header, rows }, ["Settlement", "2022"], 2022, (r, i) => {
      if (part(r) || !r[12]) return null;
      if (part(rows[i + 1])) { municipality = r[12]; return null; }
      return { name: r[12], regions: [municipality], value: Number(r[10]), old: { 2002: Number(r[8]), 2011: Number(r[9]) } };
    });
}

function croatia(): Source {
  const all = sheet(`${dir}/croatia/popis_2021-stanovnistvo_po_naseljima.xlsx`, 3);
  const top = all.findIndex((r) => r[0] === "Županija");
  const rows = all.slice(top + 1).filter((r) => r[7] === "All" && r[5]);
  return register(/\bCroatia/, { url: "https://podaci.dzs.hr/media/rqybclnx/popis_2021-stanovnistvo_po_naseljima.xlsx", title: "Census 2021: population by settlements (table)", site: "dzs.gov.hr", published: "2022" },
    { header: all[top], rows }, ["Grad/općina Town/Municipality", "Naselje Settlement", "Ukupno Total"], 2021, (r) => ({ name: r[5], regions: [r[4]], value: Number(r[8]), old: {} }));
}

const SOURCES: Record<string, Source> = {
  us: { table: estimates, url: CENSUS, title: "City and Town Population Totals: 2020–2025 (data file)", site: "census.gov", published: "2026", about: /./, settle: (c) => us.settle(c) },
  ch: { table: swissTable, url: SWISS, title: "Regionalporträts 2021: Kennzahlen aller Gemeinden (table)", site: "bfs.admin.ch", published: "2021", about: /\bSwi(?:tzerland|ss)\b/, settle: (c) => swiss.settle(c) },
  ...(existsSync(`${dir}/serbia`) && { rs: serbia() }),
  ...(existsSync(`${dir}/croatia`) && { hr: croatia() }),
};
const out = createWriteStream(outFile);
const counts: Record<string, number> = { failed_check: 0 };
const today = new Date().toISOString().slice(0, 10);
const checked = new Map<string, boolean>();
for await (const line of createInterface({ input: createReadStream(claimsFile) })) {
  const c = JSON.parse(line) as FigureClaim & { pageId: number; index: number; kind: string };
  if (c.kind !== "dated_statement") continue;
  let file = "";
  let record: OfficialRecord | null = null;
  for (const [key, s] of Object.entries(SOURCES)) {
    if (!s.about.test(`${c.shortDescription} ${c.lead}`)) continue;
    record = s.settle(c);
    file = key;
    if (record) break;
  }
  if (!record) continue;
  const id = JSON.stringify([file, record]);
  if (!checked.has(id)) checked.set(id, cellsMatch(SOURCES[file].table, record.columns, record.cells));
  if (!checked.get(id)) { counts.failed_check++; continue; }
  counts[file] = (counts[file] ?? 0) + 1;
  const { url, title, site, published } = SOURCES[file];
  if (!out.write(JSON.stringify({ pageId: c.pageId, index: c.index, sources: [{ url, title, site, published, quote: record.cells.join(" | "), columns: record.columns.join(" | "), captured: today, checked: true, verdict: "settles", official: true }] }) + "\n")) await once(out, "drain");
}
out.end();
await once(out, "close");
process.stdout.write(JSON.stringify(counts) + "\n");
