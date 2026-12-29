// ABOUTME: Tests for calendar-date reading at day, month, season, quarter and year precision.
// ABOUTME: Each date must know the last day it covers, so "passed" is decided to the month, not the year.
import { describe, expect, it } from "vitest";
import { findDates, hasPassed } from "../../src/detector/dates";

const ends = (s: string) => findDates(s).map((d) => d.end);

describe("findDates", () => {
  it.each([
    ["will open on 12 March 2026", "2026-03-12"],
    ["will open on March 12, 2026", "2026-03-12"],
    ["will open on 12th March 2026", "2026-03-12"],
    ["will run August 13–17, 2008", "2008-08-17"],
    ["will run from August 14 to 21, 2011", "2011-08-21"],
    ["will open in March 2026", "2026-03-31"],
    ["will open in Feb. 2024", "2024-02-29"],
    ["will open in early 2026", "2026-04-30"],
    ["will open in mid-2026", "2026-08-31"],
    ["will open in late 2026", "2026-12-31"],
    ["will open in spring 2026", "2026-06-30"],
    ["will open in the summer of 2026", "2026-09-30"],
    ["will open in the fall of 2026", "2026-12-31"],
    ["will open in winter 2025", "2026-03-31"],
    ["will open in Q3 2025", "2025-09-30"],
    ["will open in the second quarter of 2025", "2025-06-30"],
    ["will open in the first half of 2025", "2025-06-30"],
    ["will open by the end of 2025", "2025-12-31"],
    ["will open in 2025", "2025-12-31"],
    ["the 2025–26 season", "2026-12-31"],
    ["the 2025/26 season", "2026-12-31"],
    ["from 2025 to 2028", "2028-12-31"],
    ["between 2025 and 2028", "2028-12-31"],
    ["in the 2020s", "2029-12-31"],
  ])("%s ends %s", (text, end) => {
    expect(ends(text)).toEqual([end]);
  });

  it("reports each date once, in order, with its position", () => {
    const d = findDates("Begun in May 2019, it will open on 3 June 2025.");
    expect(d.map((x) => [x.end, x.precision])).toEqual([["2019-05-31", "month"], ["2025-06-03", "day"]]);
    expect("Begun in May 2019, it will open on 3 June 2025.".slice(d[1].start, d[1].stop)).toBe("3 June 2025");
  });

  it("does not read quantities, years BC or longer digit runs as dates", () => {
    expect(findDates("It has 2000 seats, 1,950 staff, model 20171 and dates from 1900 BC.")).toEqual([]);
    expect(findDates("a $2020 fee and 2010 m of track")).toEqual([]);
  });
});

describe("hasPassed", () => {
  it("compares the last covered day with the reference day", () => {
    const [march] = findDates("March 2026");
    expect(hasPassed(march, "2026-03-31")).toBe(false);
    expect(hasPassed(march, "2026-04-01")).toBe(true);
  });
});
