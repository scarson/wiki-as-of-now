// ABOUTME: Settles census and commune claims in bulk from official statistics files and re-checks every cell it shows.
// ABOUTME: Usage: node official-figures.mjs claims.jsonl folder-with-official-files out.jsonl
import { spawnSync } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, readFileSync } from "node:fs";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { latinSpellings } from "../../src/sources/kana";
import { hasFurtherFigures, PlaceRegister, SwissCommunes, UsPlaces, cellsMatch, parseDelimited, type FigureClaim, type FigureTable, type OfficialRecord, type RegisterPlace, type SwissMeasure } from "../../src/sources/official-figures";

const [claimsFile, dir, outFile] = process.argv.slice(2);
const CENSUS = "https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv";
const SWISS = "https://www.bfs.admin.ch/asset/de/je-d-21.03.01";
const csv = (f: string) => parseDelimited(readFileSync(`${dir}/${f}`, "latin1"));

/** Sheet cells as text; blanks keep their place, so columns stay aligned. */
function sheet(file: string, number = 1): string[][] {
  if (!existsSync(file)) throw new Error(`${file} is missing`);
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
const at: Record<Exclude<SwissMeasure, "sexes">, number> = {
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
  const all = sheet(`${dir}/serbia/4_uporedni-pregled-broja-stanovnika-1948-2022.xlsx`);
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
  const list = register(/\bCroatia/, { url: "https://podaci.dzs.hr/media/rqybclnx/popis_2021-stanovnistvo_po_naseljima.xlsx", title: "Census 2021: population by settlements (table)", site: "dzs.gov.hr", published: "2022" },
    { header: all[top], rows }, ["Grad/općina Town/Municipality", "Naselje Settlement", "Ukupno Total"], 2021, (r) => ({ name: r[5], regions: [r[4]], value: Number(r[8]), old: {} }));
  // An article on a town or municipality may state the total of all its settlements, which these rows do not give.
  return { ...list, settle: (c) => (/\bis an? (?:(?!in\b)[\p{L}-]+,? )*(?:municipality|town|city)\b/u.test(c.lead) ? null : list.settle(c)) };
}

const table = (file: string, delimiter = ","): FigureTable => parseDelimited(readFileSync(`${dir}/${file}`, "utf8").replace(/^\uFEFF/, ""), delimiter);

/** Both names of a bilingual place, with a trailing article moved to the front ("Herrera, La"). */
const spellings = (name: string) => [name, ...name.split("/")].map((n) => n.replace(/^(.+), (\S+)$/, (_, noun: string, article: string) => (article.endsWith("'") ? article + noun : `${article} ${noun}`)));

const SPANISH_PROVINCES: Record<string, string> = { Bizkaia: "Biscay", Navarra: "Navarre", Sevilla: "Seville", "Balears, Illes": "Balearic Islands", Lleida: "Lérida", Girona: "Gerona" };

function spain(): Source {
  const t = table("spain/pobmun26.csv");
  const at = t.header.indexOf("NOMBRE");
  const list = { header: t.header, rows: t.rows.flatMap((r) => [...new Set(spellings(r[at]))].map((n) => [...r, n])) };
  return register(/\b(?:Spain|Spanish|Catalonia|Andalusia|Galicia|Basque)\b/, { url: "https://www.ine.es/dynt3/inebase/index.htm?padre=525", title: "Cifras oficiales de población de los municipios: 1 January 2026 (table)", site: "ine.es", published: "2026" },
    list, ["PROVINCIA", "NOMBRE", "POB26"], 2026, (r) => ({ name: r[7], regions: [...spellings(r[1]), SPANISH_PROVINCES[r[1]] ?? ""], value: Number(r[4]), old: {} }));
}

function italy(): Source {
  const all = table("italy/POSAS_2026_it_Comuni.csv", ";").rows;
  const ALL_AGES = "999";
  const rows = all.filter((r) => r[2] === ALL_AGES);
  const header = all.find((r) => r[0] === "Codice comune")!;
  return register(/\bcomune\b/, { url: "https://demo.istat.it/app/?i=POS&l=it", title: "Resident population by municipality: 1 January 2026 (data file)", site: "demo.istat.it", published: "2026" },
    { header, rows }, ["Comune", header.at(-1)!], 2026, (r) => ({ name: r[1].split("/")[0], regions: [], value: Number(r.at(-1)), old: {} }));
}

const MEXICAN_STATES: Record<string, string> = { "México": "State of Mexico", "Michoacán de Ocampo": "Michoacán", "Coahuila de Zaragoza": "Coahuila", "Veracruz de Ignacio de la Llave": "Veracruz" };

/** Municipalities and the towns inside them share names, so each has its own register. */
function mexico(): Source {
  const t = table("mexico/iter_2020_localities.csv");
  const page = { url: "https://www.inegi.org.mx/programas/ccpv/2020/", title: "Censo de Población y Vivienda 2020: principales resultados por localidad (data file)", site: "inegi.org.mx", published: "2021" };
  const [state, mun, loc, code, total] = ["NOM_ENT", "NOM_MUN", "NOM_LOC", "LOC", "POBTOT"].map((c) => t.header.indexOf(c));
  const columns = ["NOM_ENT", "NOM_MUN", "NOM_LOC", "POBTOT"];
  const WHOLE = "0000";
  const inState = (r: string[]) => MEXICAN_STATES[r[state]] ?? r[state];
  const wholes = register(/\bMexic/, page, t, columns, 2020, (r) => (r[code] !== WHOLE || r[mun].startsWith("Total") ? null : { name: r[mun], regions: [inState(r)], value: Number(r[total]), old: {} }));
  const towns = register(/\bMexic/, page, t, columns, 2020, (r) => (r[code] === WHOLE || r[loc].startsWith("Localidades de") ? null
    : { name: r[loc], regions: [r[loc] === r[mun] ? inState(r) : r[mun]], value: Number(r[total]), old: {} }));
  return { ...wholes, settle: (c) => {
    if (/\bmunicipality\b/i.test(c.sentence)) return wholes.settle({ ...c, title: c.title.replace(/ Municipality\b/, "") });
    return /\b(?:town|city|village|community|locality|settlement)\b/i.test(c.sentence) ? towns.settle({ ...c, title: c.title.replace(/ Municipality\b/, "") }) : null;
  } };
}

function panama(): Source {
  const t = table("panama/CUADRO_10.csv");
  const plain = (s: string) => s.replace(/\s*\(.*?\)/g, "").trim();
  return register(/\bcorregimiento\b.*\bPanam/, { url: "https://www.inec.gob.pa/archivos/P0705547520231109105354CUADRO%2010.xls", title: "Censos Nacionales 2023, cuadro 10: population by province, district and corregimiento, 2000–2023 (table)", site: "inec.gob.pa", published: "2023" },
    t, ["Distrito", "Corregimiento", "Población 2023"], 2023, (r) => (r[0] !== "corregimiento" ? null : { name: plain(r[3]), regions: [plain(r[2])], value: Number(r[7]), old: { 2000: Number(r[5]), 2010: Number(r[6]) } }));
}

function estonia(): Source {
  const t = table("estonia/RL21003.csv");
  let around = "";
  return register(/\bEstonia/, { url: "https://andmed.stat.ee/en/stat/rahvaloendus__rel2021__rahvastiku_paiknemine__elukoht-ja-soo-vanusjaotus/RL21003", title: "RL21003: population by place of residence, 31 December 2021 (table)", site: "stat.ee", published: "2022" },
    t, ["Place of residence (en)", "Population 31 December 2021"], 2021, (r) => {
      const place = /^\.\.\.\.\d+ (.+?) (?:village|small town|town|city)$/.exec(r[1]);
      if (place) return { name: place[1], regions: [around], value: Number(r[3]), old: {} };
      if (/^\.\.[^.]/.test(r[1])) around = r[1].slice(2).replace(/ (?:rural municipality|city|town)$/, " Parish");
      return null;
    });
}

const US_STATES: Record<string, string> = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", PR: "Puerto Rico", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming" };

/** Census-designated places, which the yearly estimates leave out. */
function usDesignatedPlaces(): Source {
  const t = table("united_states/places_2020_census.csv");
  const [name, state, total] = ["NAME", "STUSAB", "POP100 (2020 Census population)"].map((c) => t.header.indexOf(c));
  return register(/\b(?:census-designated place|CDP|unincorporated|hamlet)\b/, { url: "https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/", title: "2020 Census Redistricting Data (P.L. 94-171), geographic header of each state (data files)", site: "census.gov", published: "2021" },
    t, ["STUSAB", "NAME", "POP100 (2020 Census population)"], 2020, (r) => {
      const place = /^(.+) CDP$/.exec(r[name]);
      return place && { name: place[1], regions: [US_STATES[r[state]] ?? r[state]], value: Number(r[total]), old: {} };
    });
}

function usTownships(): Source {
  const t = table("us_pl/us2020_places.csv");
  const COUNTY_SUBDIVISION = "060";
  return register(/\btownship\b/i, { url: "https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/", title: "2020 Census Redistricting Data (P.L. 94-171), geographic header of each state (data files)", site: "census.gov", published: "2021" },
    t, ["STUSAB", "COUNTY_NAME", "NAME", "POP100"], 2020, (r) => (r[0] !== COUNTY_SUBDIVISION ? null
      : { name: r[3], regions: [`${r[2]}, ${US_STATES[r[1]] ?? r[1]}`], value: Number(r[4]), old: {} }));
}

function sweden(): Source {
  const t = table("sweden/sweden_localities_2025.csv");
  const years = [1990, 1995, 2000, 2005, 2010, 2015, 2018, 2020, 2023];
  const old = years.map((y) => [y, t.header.indexOf(`population_${y}`)] as const);
  const newest = t.header.indexOf("population_2025");
  return register(/\bSwed/, { url: "https://www.statistikdatabasen.scb.se/pxweb/sv/ssd/START__MI__MI0810__MI0810A/LandarealTatortN/", title: "Folkmängd och landareal i tätorter, per tätort, 1960–2025 (table)", site: "scb.se", published: "2026" },
    t, ["name", "population_2025"], 2025, (r) => (r[newest] === "" ? null
      : { name: r[2], regions: [r[4]], value: Number(r[newest]), old: Object.fromEntries(old.filter(([, k]) => r[k] !== "").map(([y, k]) => [y, Number(r[k])])) }));
}

function swissResidents(): Source {
  const t = table("ch_sex/communes_2025.csv");
  const list = new SwissCommunes([t.header, ...t.rows], { population: 2, sexes: [3, 4] }, 2025);
  return { table: t, url: "https://www.pxweb.bfs.admin.ch/pxweb/en/px-x-0102010000_101/px-x-0102010000_101/px-x-0102010000_101.px/", title: "Permanent resident population by commune and sex, 2025 (table)", site: "bfs.admin.ch", published: "2026", about: /\bSwi(?:tzerland|ss)\b/, settle: (c) => list.settle(c) };
}

function bulgaria(): Source {
  const t = table("bulgaria/bulgaria_settlements_2025.csv");
  // Its yearly counts differ from census counts of the same year, so they are not compared with the claim.
  return register(/\bBulgaria/, { url: "https://www.nsi.bg/en/infostat/1089", title: "Population by settlements and sex, 31 December 2025 (table)", site: "nsi.bg", published: "2026" },
    t, ["municipality", "name", "population_2025"], 2025, (r) => (r[7] === "" || r[7] === "-" ? null : { name: r[1], regions: [r[4], r[6]], value: Number(r[7]), old: {} }));
}

function hungary(): Source {
  const t = table("hungary/hungary_settlements_2026.csv");
  return register(/\bHungary\b/, { url: "https://www.ksh.hu/docs/helysegnevtar/hnt_letoltes_2026.xlsx", title: "Magyarország helységnévtára (Gazetteer of Hungary), 1 January 2026 (table)", site: "ksh.hu", published: "2026" },
    t, ["county", "name", "population_2026-01-01"], 2026, (r) => ({ name: r[0], regions: [r[3]], value: Number(r[8]), old: {} }));
}

/** The population file names places in kanji only; the ministry's code list gives their readings. */
function japan(): Source {
  const t = table("japan/population_2026-01-01.csv");
  const people = new Map(t.rows.map((r) => [r[0], r]));
  const KINDS: Record<string, RegExp> = { 市: /ｼ$/, 町: /(?:ﾏﾁ|ﾁｮｳ)$/, 村: /(?:ﾑﾗ|ｿﾝ)$/, 区: /ｸ$/ };
  const rows = sheet(`${dir}/japan/000925835.xlsx`).flatMap(([code, , kanji, prefecture, reading]) => {
    const row = people.get(code);
    const kind = kanji && KINDS[kanji.at(-1)!];
    if (!row || !kind || !reading) return [];
    const area = latinSpellings(prefecture.replace(/(?:ｹﾝ|ﾌ|(?<=ﾄｳｷｮｳ)ﾄ)$/, ""));
    return latinSpellings(reading.replace(kind, "")).map((latin) => [...row, latin, area.join("|")]);
  });
  const at = t.header.indexOf("人口 計");
  return register(/\bJapan/, { url: "https://www.soumu.go.jp/main_content/000892952.xlsx", title: "Resident register population by municipality, 1 January 2026 (table, in Japanese)", site: "soumu.go.jp", published: "2026" },
    { header: t.header, rows }, ["都道府県名", "市区町村名", "人口 計"], 2026, (r) => ({ name: r[7], regions: r[8].split("|"), value: Number(r[at]), old: {} }));
}

function tanzania(): Source {
  const t = table("tanzania/tanzania_wards_2022.csv");
  const plain = (council: string) => council.replace(/ (?:District|Town|Municipal|City) Council$/, "");
  return register(/\bward\b.*\bTanzania/, { url: "https://www.nbs.go.tz/uploads/statistics/documents/en-1705484562-Administrative_units_Population_Distribution_Report_Tanzania_volume1a.pdf", title: "2022 Census: Administrative Units Population Distribution Report, Volume 1A (table)", site: "nbs.go.tz", published: "2022" },
    t, ["council", "ward", "population_2022"], 2022, (r) => ({ name: r[0], regions: [plain(r[2])], value: Number(r[4].replace(/,/g, "")), old: {} }));
}

function germany(): Source {
  const t = table("germany/germany_municipalities_2025.csv");
  const plain = (name: string) => name.split(",")[0];
  return register(/\bmunicipality\b.*\bGerman|\btown\b.*\bGerman/, { url: "https://www.destatis.de/DE/Themen/Laender-Regionen/Regionales/Gemeindeverzeichnis/Administrativ/Archiv/GVAuszugJ/31122025_Auszug_GV.html", title: "Gemeinden in Deutschland nach Fläche, Bevölkerung und Postleitzahl am 31.12.2025 (table)", site: "destatis.de", published: "2026" },
    t, ["name", "district", "population_2025-12-31"], 2025, (r) => ({ name: plain(r[2]), regions: [plain(r[5])], value: Number(r[8]), old: {} }));
}

const SOURCES: Record<string, Source> = {
  us: { table: estimates, url: CENSUS, title: "City and Town Population Totals: 2020–2025 (data file)", site: "census.gov", published: "2026", about: /./, settle: (c) => us.settle(c) },
  ...(existsSync(`${dir}/ch_sex`) && { residents: swissResidents() }),
  ch: { table: swissTable, url: SWISS, title: "Regionalporträts 2021: Kennzahlen aller Gemeinden (table)", site: "bfs.admin.ch", published: "2021", about: /\bSwi(?:tzerland|ss)\b/, settle: (c) => swiss.settle(c) },
  ...(existsSync(`${dir}/serbia`) && { rs: serbia() }),
  ...(existsSync(`${dir}/croatia`) && { hr: croatia() }),
  ...(existsSync(`${dir}/spain`) && { es: spain() }),
  ...(existsSync(`${dir}/italy`) && { it: italy() }),
  ...(existsSync(`${dir}/mexico`) && { mx: mexico() }),
  ...(existsSync(`${dir}/panama`) && { pa: panama() }),
  ...(existsSync(`${dir}/united_states`) && { cdp: usDesignatedPlaces() }),
  ...(existsSync(`${dir}/us_pl`) && { township: usTownships() }),
  ...(existsSync(`${dir}/sweden`) && { se: sweden() }),
  ...(existsSync(`${dir}/bulgaria`) && { bg: bulgaria() }),
  ...(existsSync(`${dir}/hungary`) && { hu: hungary() }),
  ...(existsSync(`${dir}/japan`) && { jp: japan() }),
  ...(existsSync(`${dir}/tanzania`) && { tz: tanzania() }),
  ...(existsSync(`${dir}/germany`) && { de: germany() }),
  ...(existsSync(`${dir}/estonia`) && { ee: estonia() }),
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
  if (!out.write(JSON.stringify({ pageId: c.pageId, index: c.index, sources: [{ url, title, site, published, quote: record.cells.join(" | "), columns: record.columns.join(" | "), captured: today, checked: true, verdict: hasFurtherFigures(c.sentence) ? "part" : "settles", official: true }] }) + "\n")) await once(out, "drain");
}
out.end();
await once(out, "close");
process.stdout.write(JSON.stringify(counts) + "\n");
