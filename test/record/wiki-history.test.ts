// ABOUTME: Tests the page-history reader: dates, promises, outcomes, word-for-word quotes and what it must refuse.
// ABOUTME: Uses short hand-made revisions plus saved article fixtures; no network.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findDates, monthsBetween } from "../../record/wiki/dates";
import { extractInfobox, readRevision, type Revision } from "../../record/wiki/extract";
import { buildProject } from "../../record/wiki/history";

const rev = (id: number, timestamp: string, wikitext: string): Revision => ({ id, timestamp: `${timestamp}T00:00:00Z`, wikitext });
const box = (field: string) => `{{Infobox stadium\n| name = Harbour Arena\n| ${field}\n}}\n`;

describe("findDates", () => {
  it.each([
    ["on 5 May 2019", "2019-05", "day"], ["on May 5, 2019", "2019-05", "day"], ["in March 2020", "2020-03", "month"],
    ["in the third quarter of 2021", "2021-09", "quarter"], ["Q2 2022", "2022-06", "quarter"], ["by summer 2018", "2018-08", "season"],
    ["in mid-2017", "2017-08", "part"], ["by the end of 2016", "2016-12", "part"], ["by 2025", "2025-12", "year"],
    ["on July 5,2009", "2009-07", "day"], ["on february 27 th 2008", "2008-02", "day"], ["before May 1,2010", "2010-05", "day"],
  ])("%s", (text, month, precision) => {
    expect(findDates(text)).toMatchObject([{ month, precision }]);
  });
  it("counts months across years", () => expect(monthsBetween("2018-11", "2020-02")).toBe(15));
});

describe("buildProject", () => {
  const history = [
    rev(1, "2014-02-01", "'''Harbour Arena''' is a proposed stadium in Port Town."),
    rev(2, "2015-03-01", "'''Harbour Arena''' is a stadium under construction. It is expected to open in June 2017."),
    rev(3, "2016-09-01", box("opened = March 2018 (expected)") + "'''Harbour Arena''' is a stadium under construction."),
    rev(4, "2019-01-01", box("opened = {{start date|2018|10|6}}") + "'''Harbour Arena''' is a stadium. It opened on 6 October 2018."),
  ];
  it("keeps the first promise, the later one and the real opening, each with a quote and link", () => {
    const p = buildProject("Harbour Arena", history);
    expect(p).toMatchObject({ first_promise: "2017-06", outcome: "opened", outcome_date: "2018-10", months_late: 16, silent_until: "2014-02-01" });
    expect(p.promises.map(x => x.date)).toEqual(["2017-06", "2018-03"]);
    expect(p.promises[0]).toMatchObject({ quote: "It is expected to open in June 2017.", url: "https://en.wikipedia.org/w/index.php?oldid=2" });
    expect(p.outcome_evidence?.quote).toBe("| opened = {{start date|2018|10|6}}");
  });
  it("marks a page that contradicts itself instead of guessing", () => {
    const p = buildProject("Harbour Arena", [rev(9, "2020-01-01", box("opened = 6 October 2018") + "'''Harbour Arena''' is a stadium. It opened on 4 May 2016.")]);
    expect(p.outcome).toBe("conflict");
  });
  it("does not let a side event further down the article dispute the opening", () => {
    const text = box("opened = 26 March 2008") + "'''Harbour Arena''' is a stadium.\n\n== History ==\nIt was completed in 1932 and used as a parade ground.";
    expect(buildProject("Harbour Arena", [rev(9, "2020-01-01", text)])).toMatchObject({ outcome: "opened", outcome_date: "2008-03" });
  });
  it("does not take a neighbour's opening as its own", () => {
    const text = "'''Harbour Arena''' is a stadium. The arena is south of Grand Hall, which opened in 2014.";
    expect(buildProject("Harbour Arena", [rev(9, "2020-01-01", text)]).outcome).toBe("unfinished");
  });
  it("prefers the start of service over completion in the same sentence", () => {
    const text = "'''Harbour Arena''' is an airport. It was completed on 30 June 2019 and began operations on 26 September 2019.";
    expect(buildProject("Harbour Arena", [rev(9, "2022-01-01", text)]).outcome_date).toBe("2019-09");
  });
  it("does not take the opening of a building inside the project as the project's own", () => {
    const text = "'''Block 37''' is a development in Port City. On June 1, 2016, the 38-story Marquee at Block 37 opened at 25 Main Street.";
    expect(buildProject("Block 37", [rev(9, "2020-01-01", text)]).outcome).toBe("unfinished");
  });
  it("keeps a first opening planned for the first of several parts", () => {
    const text = "'''Harbour Line''' is a metro line. The line will be built in several steps, with the first planned to open in 2011 and the fourth planned to open in 2015.";
    expect(buildProject("Harbour Line", [rev(1, "2009-11-18", text)]).first_promise).toBe("2011-12");
  });
  it("records a cancellation", () => {
    const p = buildProject("Harbour Arena", [...history.slice(0, 2), rev(5, "2018-01-01", "'''Harbour Arena''' was a proposed stadium. It was cancelled in May 2017.")]);
    expect(p).toMatchObject({ outcome: "cancelled", outcome_date: "2017-05", first_promise: "2017-06" });
  });
});

describe("what it must refuse", () => {
  const promises = (text: string) => readRevision("Harbour Arena", rev(1, "2015-01-01", text)).filter(s => s.type === "promise");
  it.each([
    "'''Harbour Arena''' is a stadium. A second phase is expected to open in 2018.",
    "'''Harbour Arena''' is a stadium. Construction is expected to begin in 2016.",
    "'''Harbour Arena''' is a stadium. The city expects the nearby Grand Hotel to open in 2017.",
    "'''Harbour Arena''' is a stadium. Due to the club's stable finances, Harbour Arena may be ready in 2016.",
    "'''Harbour Arena''' is a stadium. The arena is the last venue to be opened before the entire district is completed in 2016.",
    "'''Harbour Arena''' is a stadium. Harbour Arena will undergo construction in 2015 and is scheduled to be finished within 20 months.",
    "'''Harbour Arena''' is a stadium. The Digital Port project aims to provide all services and is expected to be completed by 2018.",
    "'''Harbour Arena''' is a stadium. The arena closed in 2014, with a new Port Interchange to open in late 2016.",
    "'''Harbour Arena''' is a stadium. It was finished ahead of schedule, before its scheduled 2015 completion date.",
    "'''Harbour Arena''' is a stadium. It was originally expected to open in 2013.",
  ])("%s", text => expect(promises(text)).toEqual([]));
  it.each([
    ["{{start date and age|November 13, 2008}}", "2008-11"], ["{{start date and age|10 February 2013}}", "2013-02"],
    ["{{Start date and age|2011|February|23|df=y}}", "2011-02"], ["{{start date|2018|10|6}}", "2018-10"],
  ])("reads the day in %s", (value, month) => {
    expect(extractInfobox(rev(1, "2020-01-01", box(`opened = ${value}`)))).toMatchObject([{ type: "opened", month, precision: "day" }]);
  });
  it("does not call a bare year a promise or an opening while that year is still running", () => {
    expect(extractInfobox(rev(1, "2011-11-07", box("opened = 2011")))).toEqual([]);
    expect(extractInfobox(rev(1, "2011-11-07", box("opened = 2011 (planned)")))).toMatchObject([{ type: "promise", month: "2011-12" }]);
    expect(extractInfobox(rev(1, "2010-11-07", box("opened = 2011")))).toMatchObject([{ type: "promise", month: "2011-12" }]);
  });
  it("never takes an estimated completion field as a real opening", () => {
    expect(extractInfobox(rev(1, "2026-10-01", box("est_completion = 2025")))).toMatchObject([{ type: "promise", month: "2025-12" }]);
    expect(extractInfobox(rev(1, "2026-10-01", box("estimated_completion = May 2025")))).toMatchObject([{ type: "promise", month: "2025-05" }]);
  });
  it("still reads a promise that names the project by its own words", () => {
    expect(promises("'''Harbour Arena''' is a stadium. The new Harbour stadium is expected to open in 2018.")).toHaveLength(1);
  });
  it("reads a date whose parts are joined by a no-break space entity", () => {
    expect(extractInfobox(rev(1, "2020-01-01", box("opened = August&nbsp;19, 2011")))).toMatchObject([{ month: "2011-08", precision: "day" }]);
  });
  it("prefers the opening field over the completion field", () => {
    const both = box("completion_date = 21 September 2011\n| opening_date = 23 November 2011");
    expect(extractInfobox(rev(1, "2020-01-01", both))).toMatchObject([{ type: "opened", month: "2011-11" }]);
  });
  it("does not read a date something will happen after as a promise", () => {
    expect(extractInfobox(rev(1, "2012-12-30", box("opened = After 2015")))).toEqual([]);
    expect(extractInfobox(rev(1, "2010-12-30", box("opened = post-2011")))).toEqual([]);
  });
  it("does not take a return to service as the opening", () => {
    const text = "'''Harbour Arena''' is a ship.\n\n== History ==\nOn 20 December 2015 Harbour Arena re-entered service after a dry dock.";
    expect(buildProject("Harbour Arena", [rev(9, "2020-01-01", text)]).outcome).toBe("unfinished");
  });
  it("does not take a later event beside the project, told further down, as its opening", () => {
    const text = "'''Harbour Highway''' is a road.\n\n== Services ==\nThere are few services alongside the highway, though a pair of roadhouses opened in 2017.\n\n== History ==\nIn January 2021 electrification of the line past Harbour Highway was completed.";
    expect(buildProject("Harbour Highway", [rev(9, "2022-01-01", text)]).outcome).toBe("unfinished");
  });
  it("still reads the project's own opening further down", () => {
    const text = "'''Harbour Highway''' is a road.\n\n== History ==\nHarbour Highway was opened on 20 September 2009.";
    expect(buildProject("Harbour Highway", [rev(9, "2022-01-01", text)]).outcome_date).toBe("2009-09");
  });
  it("skips infobox fields holding several units' dates", () => {
    const wikitext = readFileSync("test/fixtures/vogtle_electric_generating_plant.wikitext", "utf8");
    expect(extractInfobox(rev(1, "2025-01-01", wikitext))).toEqual([]);
  });
  it("stays fast on delimiter spam", () => {
    const start = performance.now();
    extractInfobox(rev(1, "2020-01-01", "{{Infobox x\n| opened = " + "{{[[".repeat(200_000)));
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
