// ABOUTME: Tests for the expired-passage detector on single sentences.
// ABOUTME: Sentences are made up to pin down rule behaviour; real accuracy is measured elsewhere on the real CFR.
import { describe, expect, test } from "vitest";
import { detectText } from "../src/detect.ts";

const ASOF = "2026-12-28";
const kinds = (s: string) => detectText(s, ASOF).map((f) => [f.kind, f.date]);

describe("listed", () => {
	test.each([
		// the passage ends itself
		["This section expires on December 31, 2010.", "self-expiry", "2010-12-31"],
		["(c) The provisions of this paragraph (c) shall cease to have effect on June 30, 2004.", "self-expiry", "2004-06-30"],
		["This subpart is effective through September 30, 2012.", "self-expiry", "2012-09-30"],
		["The authority to issue guarantees under this part terminates on October 1, 2008.", "self-expiry", "2008-10-01"],
		// a window that closed
		["Until January 1, 2012, you may use the old form.", "window", "2012-01-01"],
		["(b) Transition. Prior to March 1, 2005, an owner must keep the prior log.", "window", "2005-03-01"],
		["A carrier may continue to use the prior label until May 1, 2007.", "window", "2007-05-01"],
		["Manufacturers may exhaust existing stock through December 31, 2009.", "window", "2009-12-31"],
		["From January 1, 2003 through December 31, 2005, the rate is 5 percent.", "window", "2005-12-31"],
		// a one-time act whose deadline passed
		["Each owner must submit an initial notification no later than July 1, 2003.", "deadline", "2003-07-01"],
		["Applications must be filed by December 31, 1999.", "deadline", "1999-12-31"],
		["States shall notify the Administrator of their election on or before May 1, 2006.", "deadline", "2006-05-01"],
		// rules for one named period
		["For fiscal year 2004, the allotment is $5.", "period", "2004-09-30"],
		["For the 2008 crop year, producers must elect a payment option.", "period", "2009-12-31"],
		// a promise by an agency
		["The Secretary will publish the final list by December 31, 1998.", "promise", "1998-12-31"],
		["The Commission shall complete a review of this section by June 1, 2010.", "promise", "2010-06-01"],
	])("%s", (text, kind, date) => {
		expect(kinds(text)).toEqual([[kind, date]]);
	});
});

describe("not listed", () => {
	test.each([
		// dates that start a duty or mark a live standard
		"On or after January 1, 2010, each owner must install a guard.",
		"Beginning January 1, 2005, you must keep records.",
		"Each owner must comply with this section by January 1, 2005.",
		"You must meet the emission limit no later than June 30, 2004.",
		// dates that describe a class of things that still exist
		"Vessels constructed before January 1, 1975, must carry a pump.",
		"A permit issued prior to July 1, 1990 may remain in effect.",
		"This part applies to contracts awarded before October 1, 1995.",
		// law names, editions and citations
		"The Endangered Species Act of 1973 will apply through this part.",
		"Tests must follow ASTM D1945, approved January 1, 2003.",
		"Requests are due as provided in 70 FR 1234, January 5, 2005.",
		// still running
		"This section expires on December 31, 2030.",
		"This section expires on December 31, 2010, unless extended by the Secretary.",
		"For fiscal year 2004 and each subsequent fiscal year, the allotment is $5.",
		"For fiscal years 2004 and thereafter, a State must report.",
		"By December 31, 2005, and annually thereafter, each State must submit a plan.",
		"Until January 1, 2012, or a later date set by the Commission, you may use it.",
		// history, not a rule
		"The program was in effect until December 31, 2001.",
		"In 1998, the Board issued a report.",
		"This section shall not apply until January 1, 1989, with respect to a contract.",
		// past events that still decide who qualifies today
		"(2) For the exercise, the period June 28, 1946, through August 31, 1946, shall count as service.",
		"Veterans shall include those who served at any time during the period August 6, 1945, through July 1, 1946.",
		"An organization must file the notice within 15 months, or before March 22, 1973, whichever comes later.",
		"Until January 1, 1995, or the date of approval, whichever is the later, you may operate.",
		"Q. Will the notice requirements apply before July 1, 1983, to payments to individuals?",
		"The representative must submit weekly reports by 1900 GMT on Wednesday.",
		"The regulations shall also apply to taxable years beginning before January 1, 1954.",
		"The Standard for Floats, First Edition, June 4, 2020 (including revisions through September 9, 2021) shall be used.",
		"A station may continue to use its antenna until April 1, 1992, After April 1, 1992, all licensees are to use new antennas.",
		"This paragraph will apply to requests for relief submitted before November 19, 2014 if they qualify.",
		"The form shall be mailed to the shareholder by the 45th day (30th day for a year ending before February 26, 1964).",
		"Any emission may be used, except that recovery stations may operate at 20 kHz until May 27, 2019.",
		// examples
		"Employee A must file the claim by May 17, 1976.",
		"During the calendar year 1970 B paid accrued interest and has taken a deduction.",
		"Example 1. Until January 1, 2012, A may use the old form.",
		"For example, a payment made for fiscal year 2004 must be reported.",
	])("%s", (text) => {
		expect(kinds(text)).toEqual([]);
	});
});

test("sentences that follow an invented scenario in the same paragraph are part of the story", () => {
	expect(detectText("Assume the loan is made on February 15, 2014. The first payment is due on April 1, 2014.", ASOF)).toEqual([]);
	expect(detectText("i. For example, a creditor opens a plan. The first payment must be received by April 1, 2014.", ASOF)).toEqual([]);
});

test("the reason states only that the date has passed", () => {
	const [f] = detectText("Until January 1, 2012, you may use the old form.", ASOF);
	expect(f.why).toBe("The passage applies only until January 1, 2012. That date has passed.");
	expect(f.why).not.toMatch(/remove|delete|repeal|obsolete|should/i);
});

test("a date is not past on the day itself", () => {
	expect(detectText("This section expires on December 28, 2026.", ASOF)).toEqual([]);
	expect(detectText("This section expires on December 27, 2026.", ASOF)).toHaveLength(1);
});

test("only the expired sentence is reported, with its place in the passage", () => {
	const s = "You must keep records. Until January 1, 2012, you may use the old form. Keep it dry.";
	const [f] = detectText(s, ASOF);
	expect(f.sentence).toBe("Until January 1, 2012, you may use the old form.");
	expect(s.slice(f.offset, f.offset + f.sentence.length)).toBe(f.sentence);
});
