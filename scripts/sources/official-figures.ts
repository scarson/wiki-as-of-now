// ABOUTME: Settles census and commune claims in bulk from official statistics files and re-checks every cell it shows.
// ABOUTME: Usage: node official-figures.mjs claims.jsonl folder-with-official-files out.jsonl
import { spawnSync } from "node:child_process";
import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { SwissCommunes, UsPlaces, cellsMatch, parseDelimited, type FigureClaim, type FigureTable, type OfficialRecord, type SwissMeasure } from "../../src/sources/official-figures";

const [claimsFile, dir, outFile] = process.argv.slice(2);
const CENSUS = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv";
const SWISS = "https://www.bfs.admin.ch/asset/de/je-d-21.03.01";
const csv = (f: string) => parseDelimited(readFileSync(`${dir}/${f}`, "latin1"));

/** Sheet cells as text; blanks keep their place, so columns stay aligned. */
function sheet(file: string): string[][] {
  const part = (name: string) => spawnSync("unzip", ["-p", file, name], { maxBuffer: 1 << 28, encoding: "utf8" }).stdout;
  const plain = (s: string) => s.replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const shared = [...part("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => plain(m[1]));
  return [...part("xl/worksheets/sheet1.xml").matchAll(/<row [^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((row) => {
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

const FILES = {
  us: { table: estimates, url: CENSUS, title: "City and Town Population Totals: 2020–2025 (data file)", site: "census.gov", published: "2026" },
  ch: { table: swissTable, url: SWISS, title: "Regionalporträts 2021: Kennzahlen aller Gemeinden (table)", site: "bfs.admin.ch", published: "2021" },
};
const out = createWriteStream(outFile);
const counts: Record<string, number> = { us: 0, ch: 0, failed_check: 0 };
const today = new Date().toISOString().slice(0, 10);
const checked = new Map<string, boolean>();
for await (const line of createInterface({ input: createReadStream(claimsFile) })) {
  const c = JSON.parse(line) as FigureClaim & { pageId: number; index: number; kind: string };
  if (c.kind !== "dated_statement") continue;
  const found: [keyof typeof FILES, OfficialRecord | null] = c.lead.includes("Switzerland") || c.lead.includes("Swiss") ? ["ch", swiss.settle(c)] : ["us", us.settle(c)];
  const [file, record] = found;
  if (!record) continue;
  const id = JSON.stringify([file, record]);
  if (!checked.has(id)) checked.set(id, cellsMatch(FILES[file].table, record.columns, record.cells));
  if (!checked.get(id)) { counts.failed_check++; continue; }
  counts[file]++;
  const { url, title, site, published } = FILES[file];
  if (!out.write(JSON.stringify({ pageId: c.pageId, index: c.index, sources: [{ url, title, site, published, quote: record.cells.join(" | "), columns: record.columns.join(" | "), captured: today, checked: true, verdict: "settles", official: true }] }) + "\n")) await once(out, "drain");
}
out.end();
await once(out, "close");
process.stdout.write(JSON.stringify(counts) + "\n");
