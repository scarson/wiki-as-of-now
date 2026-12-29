// ABOUTME: Tests for reading calendar dates and periods out of regulation text.
// ABOUTME: Every mention resolves to the last day it covers, which is what "has passed" is judged on.
import { expect, test } from "vitest";
import { findDates } from "../src/dates.ts";

const ends = (s: string) => findDates(s).map((d) => [d.text, d.kind, d.end]);

test.each([
	["by December 31, 2010, the", [["December 31, 2010", "day", "2010-12-31"]]],
	["by Dec. 5, 2010", [["Dec. 5, 2010", "day", "2010-12-05"]]],
	["on the 5th day of May, 2010 or 5 May 2010", [["May, 2010", "month", "2010-05-31"], ["5 May 2010", "day", "2010-05-05"]]],
	["before 1/15/2009.", [["1/15/2009", "day", "2009-01-15"]]],
	["in February 2012", [["February 2012", "month", "2012-02-29"]]],
	["for fiscal year 2004", [["fiscal year 2004", "fiscal-year", "2004-09-30"]]],
	["FY 2005 funds", [["FY 2005", "fiscal-year", "2005-09-30"]]],
	["fiscal years 2004 through 2008", [["fiscal years 2004 through 2008", "fiscal-year", "2008-09-30"]]],
	["fiscal years 2004, 2005, and 2006", [["fiscal years 2004, 2005, and 2006", "fiscal-year", "2006-09-30"]]],
	["the 2008 crop year", [["2008 crop year", "season", "2009-12-31"]]],
	["2002 through 2007 crop years", [["2002 through 2007 crop years", "season", "2008-12-31"]]],
	["performance year 2020", [["2020", "year", "2020-12-31"]]],
	["plan years 2014 and 2015", [["2014 and 2015", "year", "2016-12-31"]]],
	["calendar year 2001", [["calendar year 2001", "calendar-year", "2001-12-31"]]],
	["for the control period in 2017, 2018, 2019, or 2020, the", [["2017, 2018, 2019, or 2020", "year", "2020-12-31"]]],
	["within CY 2022 and", [["CY 2022", "calendar-year", "2022-12-31"]]],
	["through 2006", [["2006", "year", "2006-12-31"]]],
])("%s", (text, expected) => {
	expect(ends(text)).toEqual(expected);
});

test("offsets point at the mention", () => {
	const s = "Until June 30, 2005, you may";
	const [d] = findDates(s);
	expect(s.slice(d.startOffset, d.endOffset)).toBe("June 30, 2005");
});

test.each([
	"40 CFR 2001.5 applies", "ASTM D1945-2003", "Form 2010", "$2000", "2,010 units", "section 1995", "part 2010 of this title",
	"12 U.S.C. 1951", "2000 feet", "2010 pounds", "1926.1001", "70 FR 2005", "Pub. L. 2005-3", "2000 °F", "no. 1974", "by 1900 GMT", "before 2000 hours", "in 1910.1001", "2000 or more",
])("no date in %s", (text) => {
	expect(ends(text)).toEqual([]);
});

test("impossible calendar dates are ignored", () => {
	expect(ends("February 31, 2010")).toEqual([]);
});
