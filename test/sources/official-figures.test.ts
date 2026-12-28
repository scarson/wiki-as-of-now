// ABOUTME: Tests for settling old census and commune figures from official statistics files without any AI.
// ABOUTME: A place counts as the same only when the claim's own old value also stands in the official record.
import { describe, expect, it } from "vitest";
import { hasFurtherFigures, PlaceRegister, statedPopulation, SwissCommunes, UsPlaces, cellsMatch, parseDelimited } from "../../src/sources/official-figures";

const H00 = "SUMLEV,STATE,COUNTY,PLACE,COUSUB,NAME,STNAME,ESTIMATESBASE2000,CENSUS2010POP";
const H19 = "SUMLEV,STATE,COUNTY,PLACE,COUSUB,NAME,STNAME,CENSUS2010POP,POPESTIMATE2019";
const H25 = "SUMLEV,STATE,COUNTY,PLACE,COUSUB,NAME,STNAME,ESTIMATESBASE2020,POPESTIMATE2025";
const places = new UsPlaces(
  parseDelimited(`${H00}
050,26,157,00000,00000,Tuscola County,Michigan,58266,55729
061,26,157,00000,40960,Indianfields township,Michigan,6392,6048
061,36,013,00000,16595,Clymer town,New York,1501,1698
050,19,001,00000,00000,Adair County,Iowa,8243,7682
050,19,003,00000,00000,Adams County,Iowa,4482,4029
061,19,001,00000,90001,Union township,Iowa,300,280
061,19,003,00000,90002,Union township,Iowa,410,390
`),
  parseDelimited(`${H19}
050,26,157,00000,00000,Tuscola County,Michigan,55729,52245
061,26,157,00000,40960,Indianfields township,Michigan,6048,5700
061,19,003,00000,90002,Union township,Iowa,390,385
162,48,000,37156,00000,Jacinto City city,Texas,10553,10400
157,48,201,37156,00000,Jacinto City city,Texas,10553,10400
`),
  parseDelimited(`${H25}
061,26,157,00000,40960,Indianfields township,Michigan,5950,5811
061,36,013,00000,16595,Clymer town,New York,1699,1650
061,19,001,00000,90001,Union township,Iowa,270,265
061,19,003,00000,90002,Union township,Iowa,380,371
162,48,000,37156,00000,Jacinto City city,Texas,9613,9500
`));
const us = (title: string, sentence: string, due = "2000-12-31") => places.settle({ title, sentence, due, lead: "", shortDescription: "" });

describe("UsPlaces", () => {
  it("finds the newest estimate for a township from its 2000 count", () => {
    const r = us("Indianfields Township, Michigan", "As of the census of 2000, there were 6,392 people, 2,505 households, and 1,600 families residing in the township.");
    expect(r?.cells).toEqual(["Indianfields township", "Michigan", "5811"]);
    expect(r?.columns).toEqual(["NAME", "STNAME", "POPESTIMATE2025"]);
  });
  it("finds towns and cities, and 2010 counts", () => {
    expect(us("Clymer, New York", "As of the census of 2000, there were 1,501 people residing in the town.")?.cells[2]).toBe("1650");
    expect(us("Jacinto City, Texas", "As of the 2010 census, its population was 10,553.", "2010-12-31")?.cells[2]).toBe("9500");
  });
  it("tells namesakes apart by county, or by the old value", () => {
    expect(us("Union Township, Adams County, Iowa", "As of the 2000 census, its population was 410.")?.cells[2]).toBe("371");
    expect(us("Union Township, Iowa", "As of the 2000 census, its population was 300.")?.cells[2]).toBe("265");
  });
  it.each([
    ["Indianfields Township, Michigan", "As of the census of 2000, there were 9,999 people residing in the township."],
    ["Union Township, Adams County, Iowa", "As of the 2000 census, its population was 300."],
    ["Nowhere, Iowa", "As of the 2000 census, its population was 300."],
    ["Indianfields Township, Michigan", "As of 2000 the median income for a household in the township was $6,392."],
    ["Indianfields Township, Michigan", "As of the 2000 census, 6,392 people lived in 2,505 housing units; the township was 95% White."],
  ])("does not settle %s: %s", (t, s) => expect(us(t, s)).toBeNull());
});

const communes = new SwissCommunes([
  ["", "", "Ausländer in %", "0-19 Jahre", "Beschäftigte im 1. Sektor", "Neu gebaute Wohnungen pro 1000 Einwohner", "Anzahl Privathaushalte", "Einwohner"],
  ["2885", "Eptingen", "10.65420561", "19.25233645", "81", "5.660377359", "235", "535"],
  ["1", "Roche (VD)", "38.1", "24", "9", "0", "700", "1800"],
], { foreigners: 2, young: 3, primary: 4, building: 5, households: 6, population: 7 });
const ch = (title: string, sentence: string, due = "2008-12-31") => communes.settle({ title, sentence, due, lead: `${title} is a municipality in Switzerland.`, shortDescription: "" });

describe("SwissCommunes", () => {
  it.each([
    ["As of 2008, there were 76 people employed in the primary economic sector and about 28 businesses involved in this sector.", "81"],
    ["As of 2008, 9.9% of the population are resident foreign nationals.", "10.65420561"],
    ["As of 2009, the construction rate of new housing units was 17.5 new units per 1000 residents.", "5.660377359"],
    ["As of 2000, there were 190 private households in the municipality, and an average of 2.4 persons per household.", "235"],
    ["As of 2000, children and teenagers (0–19 years old) make up 24.7% of the population.", "19.25233645"],
    ["Eptingen has a population (as of 31 December 2010) of 548.", "535"],
  ])("settles: %s", (s, value) => expect(ch("Eptingen", s)?.cells).toEqual(["Eptingen", value]));
  it("reads names with a canton", () => expect(ch("Roche, Vaud", "As of 2008, 19.9% of the population are resident foreign nationals.")?.cells).toEqual(["Roche (VD)", "38.1"]));
  it.each([
    ["Eptingen", "Most of the population (as of 2000) speaks German (93.0%).", "2000-12-31"],
    ["Eptingen", "As of 2021, 9.9% of the population are resident foreign nationals.", "2021-12-31"],
    ["Bulle", "As of 2008, 9.9% of the population are resident foreign nationals.", "2008-12-31"],
  ])("does not settle %s: %s", (t, s, due) => expect(ch(t, s, due)).toBeNull());
});

describe("SwissCommunes with a register of residents by sex", () => {
  const residents = new SwissCommunes([
    ["code", "commune", "Sex - total", "Male", "Female"],
    ["0492", "Erlach", "1393", "680", "713"],
  ], { population: 2, sexes: [3, 4] }, 2025);
  const settle = (sentence: string, due = "2008-12-31") => residents.settle({ title: "Erlach, Switzerland", sentence, due, lead: "Erlach is a municipality in Switzerland.", shortDescription: "" });
  it("answers a split by sex with both counts", () =>
    expect(settle("As of 2008, the population was 48.0% male and 52.0% female.")).toEqual({ columns: ["commune", "Male", "Female"], cells: ["Erlach", "680", "713"] }));
  it("uses the year of its own file", () => {
    expect(settle("Erlach has a population (as of 31 December 2020) of 1,390.", "2020-12-31")?.cells).toEqual(["Erlach", "1393"]);
    expect(settle("Erlach has a population (as of 31 December 2023) of 1,390.", "2023-12-31")).toBeNull();
  });
});

describe("cellsMatch", () => {
  const table = parseDelimited("A,B,C\nx,1,\"2, two\"\n");
  it("confirms each cell stands in the named column of one row", () => {
    expect(cellsMatch(table, ["A", "C"], ["x", "2, two"])).toBe(true);
    expect(cellsMatch(table, ["A", "B"], ["x", "2, two"])).toBe(false);
    expect(cellsMatch(table, ["A", "Z"], ["x", "1"])).toBe(false);
  });
});

describe("PlaceRegister", () => {
  const register = new PlaceRegister([
    { name: "Bašin", regions: ["Smederevska Palanka"], cells: ["Bašin", "401"], value: 401, old: { 2002: 520, 2011: 444 } },
    { name: "Novo Selo", regions: ["Sokobanja"], cells: ["Novo Selo", "31"], value: 31, old: { 2002: 56, 2011: 40 } },
    { name: "Novo Selo", regions: ["Vladičin Han"], cells: ["Novo Selo", "90"], value: 90, old: { 2002: 150, 2011: 120 } },
    { name: "Bregana", regions: ["Samobor", "Zagreb County"], cells: ["Bregana", "2201"], value: 2201, old: {} },
    { name: "Brezje", regions: ["Sveta Nedelja"], cells: ["Brezje", "1700"], value: 1700, old: {} },
    { name: "Brezje", regions: ["Sveti Ivan Zelina"], cells: ["Brezje", "120"], value: 120, old: {} },
  ], { columns: ["Settlement", "Total 2022"], year: 2022 });
  const settle = (title: string, sentence: string, lead: string, due = "2011-12-31") => register.settle({ title, sentence, due, lead, shortDescription: "" })?.cells ?? null;
  it("matches by name and region, and by the old value where the file has it", () => {
    expect(settle("Bašin", "According to the 2011 census, the village has a population of 444 people.", "Bašin is a village in the municipality of Smederevska Palanka, Serbia.")).toEqual(["Bašin", "401"]);
    expect(settle("Novo Selo (Sokobanja)", "According to the 2002 census, the village has a population of 56 people.", "A village in the municipality of Sokobanja, Serbia.", "2002-12-31")).toEqual(["Novo Selo", "31"]);
    expect(settle("Bregana", "According to the 2001 census, the town has 2,518 residents living in an area of 2.81 km2.", "Bregana is a settlement that is part of the town of Samobor, Croatia.", "2001-12-31")).toEqual(["Bregana", "2201"]);
    expect(settle("Brezje, Sveta Nedelja", "Brezje has a population of 1,506 (census 2011).", "Brezje is a settlement in Sveta Nedelja, Croatia.")).toEqual(["Brezje", "1700"]);
  });
  it("accepts a place its larger area is named after", () => {
    const parish = new PlaceRegister([{ name: "Haljala", regions: ["Haljala Parish"], cells: ["Haljala", "1093"], value: 1093, old: {} }], { columns: ["Place", "2021"], year: 2021 });
    expect(parish.settle({ title: "Haljala", sentence: "As of the 2011 census, the settlement's population was 1,084.", due: "2011-12-31", lead: "Haljala is a small borough in Estonia.", shortDescription: "" })?.cells).toEqual(["Haljala", "1093"]);
  });
  it("refuses another old value, another region, a far-off size, a recent claim and a part of the population", () => {
    const lead = "Bašin is a village in the municipality of Smederevska Palanka, Serbia.";
    expect(settle("Bašin", "According to the 2011 census, the village has a population of 445 people.", lead)).toBeNull();
    expect(settle("Bašin", "According to the 2011 census, the village has a population of 444 people.", "A village in Leskovac, Serbia.")).toBeNull();
    expect(settle("Bregana", "As of 2001 it had a population of 4,500.", "A settlement in Samobor, Croatia.", "2001-12-31")).toBeNull();
    expect(settle("Bregana", "As of 2021 it had a population of 2,300.", "A settlement in Samobor, Croatia.", "2021-12-31")).toBeNull();
    expect(settle("Bašin", "According to the 2011 census, the municipality of Smederevska Palanka has a population of 444 people.", lead)).toBeNull();
  });
});

describe("statedPopulation", () => {
  it("reads the figure however the sentence puts it", () => {
    expect(statedPopulation("As of the 2010 census, the population of the CDP was 878, compared to 3,414 for the entire town.")).toBe(878);
    expect(statedPopulation("As of the 2010 census the population was 757 residents.")).toBe(757);
    expect(statedPopulation("Its population as of 1990 was 12,393; its population as of 2000 was 2,839.", 2000)).toBe(2839);
    expect(statedPopulation("Its population as of 1990 was 12,393; its population as of 2000 was 2,839.", 2010)).toBeNull();
    expect(statedPopulation("As of 2005, the population of the village's northern half was 300 lower.")).toBeNull();
  });
});

describe("hasFurtherFigures", () => {
  it.each([
    "As of the census of 2000, there were 1,027 people, 485 households, and 317 families residing in the CDP.",
    "As of the 2020 census, its population was 672 and it contained 278 housing units.",
    "As of 2008, there were 76 people employed in the primary economic sector and about 28 businesses involved in this sector.",
    "As of 2000, there were 190 private households in the municipality, and an average of 2.4 persons per household.",
    "As of 2000, children and teenagers (0–19 years old) make up 24.7% of the population, while adults (20–64 years old) make up 59.7%.",
    "As of 2010, the municipality had a total population of 7,000, up from 5,236 as of 2005, of whom 12.5% were under 5.",
  ])("finds more than one dated figure: %s", (s) => expect(hasFurtherFigures(s)).toBe(true));
  it.each([
    "As of 31 December 2004, it had a population of 5,137 and an area of 8.0 km2.",
    "As of 2008, the population was 48.0% male and 52.0% female.",
    "As of 2000, there were 190 private households in the municipality.",
    "As of 2010, the municipality had a total population of 7,000, up from 5,236 as of 2005.",
  ])("finds one: %s", (s) => expect(hasFurtherFigures(s)).toBe(false));
});
