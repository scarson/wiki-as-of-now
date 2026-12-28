// ABOUTME: Tests for settling old census and commune figures from official statistics files without any AI.
// ABOUTME: A place counts as the same only when the claim's own old value also stands in the official record.
import { describe, expect, it } from "vitest";
import { SwissCommunes, UsPlaces, cellsMatch, parseDelimited } from "../../src/sources/official-figures";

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

describe("cellsMatch", () => {
  const table = parseDelimited("A,B,C\nx,1,\"2, two\"\n");
  it("confirms each cell stands in the named column of one row", () => {
    expect(cellsMatch(table, ["A", "C"], ["x", "2, two"])).toBe(true);
    expect(cellsMatch(table, ["A", "B"], ["x", "2, two"])).toBe(false);
    expect(cellsMatch(table, ["A", "Z"], ["x", "1"])).toBe(false);
  });
});
