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

test("a run of years is named whole", () => {
	expect(kinds("(1) For each control period in 2009 through 2014 for which the unit is to be allocated allowances, the authority will record them.")).toEqual([["window", "2014-12-31"]]);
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

describe("error groups found by reading every listed passage from builder agencies", () => {
	test.each([
		// historical data ranges feed a live formula
		"Whiting quota will be allocated based on the permit's relative history from 1994 through 2003.",
		"Counties shall be defined using the Census Bureau's data reflecting names valid through January 1, 2017.",
		"The Administrator shall calculate the share based on landings for the base period 1985 through 1990.",
		"Licensees may use later editions, but including only those editions through 1982.",
		"There will be deducted the unpaid principal of the note and the unpaid interest thereon through September 30, 1931.",
		// the month May is not the verb may
		"(v) In Kansas, May 22 through June 16, 2008;",
		"May 9, 1916, through April 5, 1917, in the case of a veteran who during such period served in Mexico.",
		// history told after a date
		"(iii) Prior to May 6, 2015, the partnership was publicly traded and had entered into a binding agreement;",
		"(2) Prior to December 31, 2010, has sold securities to one or more investors that are not related persons;",
		"Between August 1994 and August 1998, there have been 21 recalls of such clothing.",
		// "before" that sorts people, papers or claims
		"The Commissioner will consider students who have completed the course before March 16, 1979, as having completed it.",
		"The Service must deny any motion to reopen a decision if the decision became final before November 12, 1999.",
		"You must include evidence of consumption of the notified substance for food use by consumers prior to January 1, 1958.",
		"For numbers on returns and other documents which must be filed before April 16, 1974, see the earlier edition.",
		"Networks shall not interfere with networks for which complete notification is considered as having been received by the Bureau prior to 18 November 1995.",
		"In applying the criteria, we will consider services that were provided, including services before October 1, 1981.",
		// a live rule with a passed first instance
		"A carrier shall file data no later than June 30, 2012, for the first year, and on the date it files its annual tariff in subsequent years.",
		"The servicer shall mail a notice no later than June 30, 2016, or September 30 of the first calendar year in which the bank has had a change in status.",
		"A listing of each district will be published on or before October 1, 1995, and whenever updated.",
		"Refund amounts must be paid by December 31 of each report year, except that amounts for 2023 must be paid and reported by February 28, 2025.",
		"For the 2017 fishing year and every fishing year after 2017, the deadline is July 1.",
		"Beginning on January 1, 2014, a bank may include in capital debt issued prior to September 12, 2010.",
		// continuing performance, not a one-time act
		"Licensees shall provide signal coverage over at least 35 percent of the area no later than June 13, 2013.",
		// quoted amendments and illustrations
		"Paragraph (n) will be amended to read: “Engineering controls shall be reported no later than May 31, 2010.”",
		"Thus, an organization with an accounting period ending in 2007 is required to submit a notice by May 15, 2008.",
		"This paragraph shall terminate at midnight on December 31, 2019, provided that if Congress further extends this date, the rules remain in effect.",
	])("%s", (text) => {
		expect(kinds(text)).toEqual([]);
	});

	test("a span of fiscal years is dated by its last year", () => {
		expect(detectText("For FY 2011 through FY 2018, a hospital must have fewer than 1,600 discharges.", ASOF)[0]).toMatchObject({ dateText: "FY 2018", date: "2018-09-30" });
	});

	test.each([
		"The PSC bycatch limit will be an annual amount based on the ratio in each open target category from 2009 through 2019.",
		"NMFS will mail an application to receivers with a valid permit in each of any two years from 1998 through 2004, as documented on fish tickets.",
		"Before May 5, 2010, then the veteran's lifetime limit is $4,100.",
		"Secret information shall be stored in the same manner or, until October 1, 2012, in a container that is locked.",
		"The thresholds shall apply to systems for which complete notification information has been received by the Bureau by 14 November 2007.",
		"You must include evidence of a history of consumption of the notified substance by consumers prior to January 1, 1958, and evidence of safety.",
	])("a date that sorts or measures is not an end: %s", (text) => {
		expect(kinds(text)).toEqual([]);
	});

	test("a dated condition in a list under an if-clause is not a window of its own", () => {
		const context = ["(b) The veteran's lifetime limit is as follows, if the veteran first applies:"];
		expect(detectText("(i) Before May 5, 2010, then the limit is $4,100.", ASOF, context)).toEqual([]);
		expect(detectText("(i) Until May 5, 2010, the limit is $4,100.", ASOF, ["(b) Limits."])).toHaveLength(1);
	});

	test.each([
		["This section will be enforced from December 2, 2025, through January 31, 2026.", "window"],
		["From March 26, 2015 through December 31, 2017, a program may use the prior screening form.", "window"],
		["Each State must provide a copy of its plan to CMS by June 30, 2005.", "deadline"],
		["Except as provided in paragraph (b), applications must be filed by June 30, 2005.", "deadline"],
		["All claims must be submitted before June 30, 2005.", "deadline"],
		["Licensees authorized prior to December 7, 2000 may continue to use bandwidths wider than 11.25 kHz until January 1, 2005.", "window"],
		["Expenses shall be assigned to the Carrier Common Line element until March 31, 1989.", "window"],
		["Before January 1, 2001, if the claimant's earnings were less than the amount in Table 2, the Board will generally consider the work minor.", "window"],
		["Beginning July 1, 2012 and until June 30, 2013, each study area's support shall not exceed $250 per line.", "window"],
		["Effective January 1, 2006, and prior to January 1, 2011, payment for drugs is based on the methodology in § 414.904.", "window"],
		["For payment year 2021, the attestation must be provided by December 31, 2020.", "deadline"],
		["Carriers shall complete all translation and routing necessary to deliver 911 calls no later than September 11, 2002.", "deadline"],
		["An application is timely filed and shall be accepted if it is received on or before June 9, 2003.", "deadline"],
		["An applicant with proof of construction may extend the period for determining landings through December 31, 2004.", "window"],
		["For FY 2011 through FY 2018, a hospital must have fewer than 1,600 discharges.", "window"],
	])("still listed: %s", (text, kind) => {
		expect(kinds(text).map((k) => k[0])).toEqual([kind]);
	});
});

describe("rules confined to closed time", () => {
	test.each([
		// closed on both sides
		["For taxable years beginning after December 31, 1999, and before January 1, 2005, the factor in Table U applies.", "window"],
		["If the valuation date of the transferred interest is after April 30, 1999, and before May 1, 2009, the fair market value is its present value.", "window"],
		["For services furnished during the period July 1, 2004 through December 31, 2009, the amount is subject to a floor.", "window"],
		// an opening clause about things that come and go
		["However, for taxable years beginning prior to January 1, 1986, the cost of samples may be treated as a marketing expense.", "window"],
		["With respect to notices received prior to September 1, 1993, a payor may treat the first name as the relevant name.", "window"],
		["For plan years beginning before January 1, 2017, the SHOP must ensure that an issuer notifies the employee.", "window"],
		["In the case of transfers for which the valuation date is after April 30, 1999, and before May 1, 2009, the present value is determined under paragraph (f)(3).", "window"],
		["(iii) The limitation is not applied for services furnished from December 8, 2003 through December 31, 2005.", "window"],
		["On or after April 14, 2023 and prior to September 11, 2023, any representations made about a television must be based on this appendix.", "window"],
		["Each Bank shall make the agreement available to the public until at least April 1, 2002.", "window"],
		["The FY 2026 annual fee for each operating power reactor that must be collected this year is $5,554,000.", "period"],
		// a passage that limits itself
		["This section applies to refunds payable on or before January 1, 1999.", "self-expiry"],
		["Paragraphs (g)(1) through (4) of this section apply on and after May 1, 2009, and before June 1, 2023.", "self-expiry"],
		["The terms of this section will no longer be in effect as of January 1, 1999.", "self-expiry"],
		["For the period from November 1, 2024, through June 30, 2025, the compensation level shall be $1.17 per minute.", "window"],
		["Notwithstanding paragraph (b)(1), a member bank may, from December 2, 2020, through December 31, 2021, make the election if it has no foreign offices.", "window"],
		["However, until December 31, 2006, channels other than those listed may be planned and assigned in pairs.", "window"],
		["Amounts that become deductible in taxable years beginning before September 23, 2014 may be attributed under the proposed regulations.", "window"],
		["The Annual Assessment for the calendar year 2024 shall be in the amount of $39,050,000.", "period"],
		["For performance year 2020, the ACO remains in the same level of the track.", "period"],
		// deadlines written first or in the middle
		["The initial application must be received by NMFS or postmarked no later than February 29, 2020.", "deadline"],
		["The completed application must be either postmarked or hand-delivered to NMFS no later than December 26, 2017.", "deadline"],
		["The annual report for the year ending December 2004 must be filed on April 25, 2005.", "deadline"],
		["A Bank shall terminate the membership of any captive described in this section no later than February 19, 2021, as provided under § 1263.27.", "deadline"],
		["Each agency must provide initial notice within 60 calendar days after September 18, 2006.", "deadline"],
		["This plan may be submitted at any time after January 1, 2005, but no later than December 31, 2006.", "deadline"],
		["An operator may elect to be subject to the rules by notifying the authorized officer in writing prior to August 30, 1983.", "deadline"],
		["By December 18, 2015, Ohio shall amend its program to require a list of violations.", "deadline"],
		["The agency shall, by August 24, 1987, evaluate its current policies and practices.", "deadline"],
		["Within 60 days of September 29, 2000, each Federal agency shall publish in the Federal Register a notice of the programs covered.", "deadline"],
		["The quarterly financial report for the period July 1 through September 30, 2005 must be filed on or before December 13, 2005.", "deadline"],
		["The election to apply section 46(f) must be made before June 28, 1975, in the manner provided in paragraph (c).", "deadline"],
		["The governing body must adopt a resolution or ordinance on or before November 1, 1983.", "deadline"],
		["The corporation shall make this revocation by sending a written statement of revocation on or before April 8, 1980.", "deadline"],
	])("%s", (text, kind) => {
		expect(kinds(text).map((k) => k[0])).toEqual([kind]);
	});

	test.each([
		"For taxable years beginning before January 1, 1964, and for taxable years beginning after December 31, 1966, all amounts paid are subject to the limitation.",
		"For awards based on claims received prior to October 1, 1984, or on or after December 10, 2004, the rate is the first day of the month.",
		"For discharges on or after October 1, 2012 and before October 1, 2018, and for discharges on or after October 1, 2021, the minimum value is the higher of two values.",
		"A claim is a Group A claim if the Master has decided it by sending a letter postmarked on or before December 17, 2015 to the claimant.",
		"The rules of paragraph (b)(4) of this section that apply to taxable years beginning before January 1, 2006, are contained in § 31.6302-1 as in effect prior to that date.",
		"This section is effective for later years, but in no event does this section apply to taxable years ending before April 15, 2008.",
		"A rural hospital with less than 250 beds in its most recent cost reporting period ending on or before September 30, 2002, is exempt from any reduction.",
		"The Director has determined that, except where payments were being made prior to January 4, 1999, direct payments will no longer be made.",
		"If the limitation applies to pay attributable to services performed in a year beginning after December 31, 2009 and before January 1, 2013, the limitation is calculated separately.",
		"For taxable year 2022, CORP 1 is not an ATEO and therefore does not need to identify covered employees.",
		"For claims filed before March 27, 2017, the rules in § 416.927 apply.",
		"For applications filed on or before April 21, 2000, the maximum qualifications are set as of that date.",
		"For purposes of this section, a pre-effective date taxable year is a taxable year beginning before January 1, 1987, that is described here.",
		"For purposes of this paragraph, whether pay is attributable to services performed in a taxable year beginning before January 1, 2010, is determined by a method.",
		"Taxable years ending before January 1, 1970 shall not be included in computing the average described in this subparagraph.",
		"For covered transactions consummated on or before January 10, 2021, the loan is not precluded from being a qualified mortgage.",
		"For individuals qualified under paragraph (b), who were performing testing on or before January 19, 1993, the requirements are not effective.",
		"Paragraph (e)(3) of this section applies without regard to whether a parent executed the declaration in a taxable year beginning on or before July 2, 2008.",
		"An election must be made by filing amended returns for each taxable year beginning before January 1, 1975, with a statement.",
		"For this purpose, changes will be considered to have been adopted prior to June 14, 2010 if they were announced.",
		"A telephone system shall provide automated dispatchable location no later than January 6, 2021;",
		"The notice must show that the team had invoked the rule during the period from January 1, 2012, through November 23, 2014;",
		"However, a taxpayer may apply this section in its entirety for taxable years beginning after December 31, 2017, and ending before December 23, 2019, provided that it applies the section to all later years.",
		"For vessels built after December 31, 1969, and before January 1, 1975, the owner must carry a fire pump.",
		"For employees hired before January 1, 1984, the agency must withhold at the lower rate.",
		"By January 1, 2005, each facility must comply with the standard in this section.",
		"By July 1, 2008, each operator must have a written program and keep it current.",
		"This section applies to buildings constructed before January 1, 1990.",
		"For loans made before July 1, 1998, the lender must use the simple interest method.",
		"For taxable years beginning before January 1, 2012, see § 1.45-1 as contained in 26 CFR part 1.",
		"With respect to property placed in service before January 1, 1987, the taxpayer must continue the same method.",
	])("not listed: %s", (text) => expect(kinds(text)).toEqual([]));
});

test("days counted from a date run out only when they are over", () => {
	const text = "Each agency must provide initial notice within 60 calendar days after November 18, 2026.";
	expect(detectText(text, "2026-12-28")).toEqual([]);
	expect(detectText(text, "2027-02-01")[0]).toMatchObject({ kind: "deadline", date: "2027-01-17", dateText: "November 18, 2026", why: "The passage sets a one-time deadline within 60 days of November 18, 2026. That time has passed." });
});

test.each([
	["However, for awards and commitments in process prior to the December 23, 1989 effective date of these provisions, but not made before December 23, 1989, disclosure forms shall not be required at time of award or commitment but shall be filed within 30 days.", "window"],
	["For awards and commitments in process prior to December 23, 1989, but not made before that date, certifications shall be required at award or commitment, covering activities occurring between December 23, 1989, and the date of award or commitment.", "window"],
	["Notwithstanding any other provision of this part, a potential applicant for a license may until July 23, 2005 elect to use the licensing procedures of this part.", "window"],
	["(m) Products purporting to be beverages that contain juices are exempted from the provisions of this section until May 8, 1994.", "window"],
	["The following is required until April 7, 2026.", "window"],
	["The provisions of this subpart apply to facility services furnished before January 1, 2008.", "self-expiry"],
	["This section shall cease to be effective after the reporting period that ends March 31, 2021.", "self-expiry"],
	["For the purposes of enforcement, actual notice will be used from December 9, 2020 until December 17, 2020.", "window"],
	["Note: Prior to November 6, 2017, manufacturers must make any representations in accordance with this appendix.", "window"],
	["During the period ending on January 18, 2013, an alien may, upon application, be classified as an investor.", "window"],
	["Notwithstanding paragraph (f)(4) of this section, commencing July 1, 2018 and ending June 30, 2023, the maximum total dollar amount a carrier must impute is limited as follows:", "window"],
	["This paragraph (b)(3) applies for calendar years 2014 through 2018.", "period"],
	["In 2022, eligible hospitals are required to report on the measure in paragraph (e)(4)(iv) of this section, but no points are available for this measure.", "period"],
	["If a hospital has not demonstrated it is a user in a prior year, the reporting period is any continuous 90-day period within CY 2019 and applies for the FY 2019 payment adjustment year.", "period"],
	["(9) Eligible hospitals whose first payment year is FY 2019 may receive such payments for FYs 2019 through 2021.", "period"],
	["A person in charge who is not a licensed engineer on August 15, 2013 must obtain that license from a U.S. State by August 15, 2014.", "deadline"],
	["For fees due pursuant to paragraph (d)(4)(i) of this section, the public broadcasting entity shall pay the required royalty rate to GMR not later than January 31, 2023.", "deadline"],
	["You must have your vessel response plan updated and submitted to the Coast Guard by February 22, 2011.", "deadline"],
	["The Judges shall commence a proceeding to determine the initial assessment by publication no later than July 8, 2019, of a notice in the Federal Register.", "deadline"],
	["Owner/operators are required to notify TSA of applicability within 30 days of June 22, 2020.", "deadline"],
	["Associations that hold metal must dispose of such metal as soon as practicable, but not later than one year from April 1, 2018.", "deadline"],
	["Until March 31, 2015, a qualified employee climbing poles need not use fall protection equipment, unless conditions could cause the employee to lose grip.", "window"],
	["A completed claim must be filed within 90 days of January 1, 2010 (the effective date of these provisions), unless that day is a Federal holiday or Sunday in which case it will fall to the next business day.", "deadline"],
])("time run out in another shape: %s", (text, kind) => {
	expect(kinds(text).map((k) => k[0])).toEqual([kind]);
});

test.each([
	"Until March 31, 2015, the permit is valid, unless extended by the Administrator.",
	"In 2010, the agency was required to report on the measure.",
	"In 2010, the standards are based on the census.",
	"The operator must obtain a license before January 1, 2010 if the vessel is in service.",
	"A company in business prior to December 23, 1989, but not registered before that date, must register each vessel.",
	"The section applies to vessels for calendar years 2014 through 2018 and each later year.",
	"For the guideline class and taxable year, the taxpayer adopted the procedure prior to January 12, 1971, by expressly so indicating in a proceeding that must be shown.",
	"In the unlikely circumstance that inconsistent elections are filed prior to April 11, 2005, the entity may nevertheless request permission from the Commissioner.",
	"By November 25, 2026, for each student who completes an approved course, the school must electronically submit to the Coast Guard, within 5 business days of completion, the information listed.",
	"By January 31, 2024, 2025, and 2026, recipients of support shall file with the Commission a report of how they spent the support.",
	"Such designations, identifying goods as eligible for entry, must have been made by notices published in the Federal Register no later than November 15, 2002.",
	"A shareholder who made the deemed dividend election after May 1, 1992, and before January 27, 1997, may elect to change its qualification date to the first day of the first year.",
	"For taxes paid on accumulated profits that arose in taxable years beginning before January 1, 1987, the credit shall be reduced.",
	"If a hospital begins training residents in a residency training program for the first time on or after January 1, 1995, but before October 1, 2012, the adjustment to the cap is the sum of two amounts and must be reported.",
	"These rules also apply with respect to a revocation of an election where such election was made on or before December 31, 1952.",
	"However, in the case of an election made before August 9, 1973, a document other than Form SS-16 shall constitute a certificate of election.",
	"For the purpose of determining the method of accounting in the case of an association which was exempt from tax for taxable years beginning prior to January 1, 1952, the method used in the return shall be deemed proper.",
	"Licensees must dispose of waste within one year of receipt after January 1, 2010.",
])("still not listed: %s", (text) => {
	expect(kinds(text)).toEqual([]);
});

describe("what the first final check showed was missing", () => {
	test.each([
		["(j) A pilot of a turbojet aircraft that is type certificated for one pilot does not have to comply with the check requirements in paragraph (a)(1) of this section until October 31, 2012.", "window"],
		["The operator is not required to provide data transmission capability until September 7, 2026.", "window"],
		["The recordkeeping requirements in paragraph (d) of this section also do not apply to articles until October 31, 2024.", "window"],
		["However, this requirement does not apply until December 27, 2004 to pipelines on which test leads were not required.", "window"],
		["Except for transportation by aircraft and until December 31, 2020, a packaging marked in accordance with § 172.316 of this part is not required to be marked with the limited quantity marking.", "window"],
		["If your initial startup date was on or before September 3, 2019, then until January 6, 2021, you must develop a written malfunction plan.", "window"],
		["You may delay meeting the exhaust emission standards until 2013 for Class II engines and until 2014 for Class I engines.", "window"],
		["Otherwise, the authority to use automatic on-board recording devices under this section ends on December 18, 2017.", "self-expiry"],
		["Agreements entered into under this section shall expire on February 5, 1992.", "self-expiry"],
		["These variances and permits expire on April 22, 1996.", "self-expiry"],
		["The final free and restricted percentages for merchantable hazelnuts for the 2006-2007 marketing year shall be 8.2840 percent and 91.7160 percent, respectively.", "period"],
		["(1) Prior to July 8, 2015. When issuing a permit to a person prior to July 8, 2015, a State must meet the requirements in § 383.71(a)(1):", "window"],
		["For a control period before 2021, the Administrator will notify the public of the amount of allowances allocated.", "window"],
		["By August 1 of each year from 2015 through 2020, the Administrator will record in each source's compliance account the allowances allocated.", "window"],
		["For the application due date of August 1, 2023 only, the State may submit the assurance required in paragraph (d) of this section.", "window"],
		["For vehicles manufactured on or after September 1, 2014, and before September 1, 2015, the number of vehicles complying with this standard must not be less than 75 percent of:", "window"],
		["By September 30, 2007, the Administrator will record in the compliance account the allowances allocated for the units at the source.", "deadline"],
		["Before August 28, 2019, for each existing source and for each new source for which construction commenced after May 26, 2000 and before April 9, 2018, you must maintain your written plan.", "window"],
		["The agreement shall provide that all actions necessary to ensure accessible boarding are completed as soon as practicable, but no later than December 3, 2015.", "deadline"],
		["(i) No less than 25 percent of the initial process hazards analyses shall be completed by May 26, 1994;", "deadline"],
		["If the postmark is missing, and the application was mailed from within the United States, the Service will consider the application to be timely filed if it is received on or before June 9, 2003.", "deadline"],
		["You may delay meeting the Phase 3 exhaust emission standards until 2013 for Class II engines and until 2014 for Class I engines.", "window"],
		["Unless required by the aircraft's operating limitations, a pilot-in-command of an experimental aircraft does not have to comply with the proficiency check requirements in paragraph (a)(1) of this section until October 31, 2012.", "window"],
		["(c) Each applicant that submits an application for an electric program loan between October 12, 2004 and July 12, 2005 shall perform an initial assessment of its system.", "window"],
		["By no later than September 1, 2020, each Class I railroad conducting operations with 400,000 total employee work hours annually or more in operation as of January 1, 2020, shall declare the designation of each of its existing employees by category.", "deadline"],
		["When issuing a permit to a person prior to July 8, 2015, a State must meet the requirements in § 383.71(a)(1):", "window"],
		["You may use these Phase 2 emission credits only in the 2012 and 2013 model years for Class I engines and only in the 2011 through 2013 model years for Class II engines.", "period"],
		["Phased-in net worth requirements for 2010 and 2011—(i) Applicants.", "window"],
		["On or before December 29, 2020, for each existing source, you must be in compliance with the emission limits in Table 1.", "window"],
		["Before January 21, 2021, for each affected source, you must submit the emission limit option that you have chosen to meet.", "window"],
		["An EP scheduled to be in Stage 1 in 2015 may exclude the measures specified in paragraph (e)(3) of this section in 2015.", "period"],
		["NOX allowances recorded under paragraph (c)(6) of this section may be deducted for compliance for the control period in 2004 or 2005.", "period"],
		["The State must include a proposed timeline that implements a competitive contracting process for program year 2016.", "period"],
		["Except as specified in paragraph (b)(2) of this section, the following fees apply in 2020 for motor vehicles and motor vehicle engines:", "period"],
		["The requirements of this part shall not apply to the credit exposure arising from a derivative transaction until October 1, 2013.", "window"],
		["States will not be held out of compliance with the requirements of paragraph (h)(1) of this section prior to July 1, 2025, so long as they comply with the corresponding standard.", "window"],
		["The Corporation will levy assessments from January 1, 2005 through September 30, 2014 on certain domestic manufacturers.", "window"],
		["For existing impounding structures, markers shall be placed before May 1, 1976.", "deadline"],
		["An alien may submit another application with fee, provided that the application is submitted on or before June 4, 2003.", "deadline"],
		["Funding under paragraph (a) of this section is available only for expenditures incurred on or before September 30, 2022, except for expenditures related to audits.", "window"],
		["For the year 2006, 23 percent of the total number of dwelling units financed by each enterprise's mortgage purchases.", "period"],
		["For claims or statements made on or after August 1, 2016, but before January 1, 2017, the maximum penalty which may be assessed under this part is $10,781.", "window"],
		["By November 7, 2011, the Administrator will record in each source's compliance account the allowances allocated to the units at the source, unless the State has notified the Administrator otherwise.", "deadline"],
		["Each construction permit holder shall, by June 10, 1983, submit to the appropriate Regional Office the current description of its program, unless it has done so.", "deadline"],
		["If the State does not submit a complete revision, the Administrator will record by October 1, 2015 in each source's compliance account the allowances allocated.", "promise"],
		["You must notify the Compliance Officer by September 30, 2010 whether or not you will submit test reports for each of the four years from 2007 through 2010.", "deadline"],
		["No field office will close before January 1, 1996.", "window"],
		["During the period from June 22, 2009, through March 23, 2010, a manufacturer may remove packages of pipe tobacco that do not meet the requirements, provided that such packages bear the mark.", "window"],
		["During the calendar quarter beginning on July 1, 2020, and until March 31, 2021, no savings association may make a distribution.", "window"],
		["Entities submitting the above certifications in lieu of a completed plan on January 26, 1992, must submit a complete plan by July 26, 1992.", "deadline"],
		["The public lands described in a withdrawal application filed before October 21, 1976, shall remain segregated through October 20, 1991, from settlement, sale or entry.", "window"],
		["You must shut down no later than October 3, 2005.", "deadline"],
		["You must conduct the first periodic performance test before March 15, 2022, unless you are already required to complete periodic performance tests.", "deadline"],
		["Self-evaluation. Each recipient education institution shall, within one year of February 20, 2001:", "deadline"],
		["The salable quantity for each class of spearmint oil during the marketing year beginning on June 1, 2024, shall be as follows:", "period"],
		["This section will only apply to regional plans offered during 2006 or 2007.", "period"],
		["For vehicles manufactured on or after September 1, 1998 and before September 1, 2002, a percentage of the manufacturer's production shall conform to the requirements.", "window"],
		["The state regulation is fully enforceable up to and including April 30, 2010.", "window"],
		["By January 21, 1997, New Mexico shall further revise its statute to provide a definition for eligible lands.", "deadline"],
		["Storage containers will not be required to comply with the provisions of paragraph (c) of this section until May 31, 1977.", "window"],
		["At any time prior to January 13, 2017, the agency may submit enforceable emissions limits for one or more sources.", "window"],
		["For affected sources prior to December 1, 2020, you must develop a written plan for emission control devices.", "window"],
		["For existing sources, before September 3, 2019, if there was a deviation from an emission limitation, you must report it.", "window"],
		["On and before March 9, 2021, for affected sources, you must be in compliance with the emissions limitations.", "window"],
		["The provisions of this section apply to enrollment periods that begin before August 1, 2011.", "self-expiry"],
		["The authorization contained in this paragraph shall expire at the close of business on January 14, 1980.", "self-expiry"],
		["An operator must reassess a covered segment on which a prior assessment is credited by no later than December 17, 2009.", "deadline"],
		["Until March 31, 2016, any fecal coliform-positive repeat sample constitutes a violation of the limit.", "window"],
		["For Fund Year 2022-23, comprising the period from July 1, 2022, through June 30, 2023, the compensation level shall be $1.9576 per minute.", "window"],
		["The passenger rail operation is required to meet with its directly affected employees by July 2, 2020, to address the consultation process;", "deadline"],
		["For a plan year beginning in the calendar year 2014, cost sharing may not exceed the following:", "period"],
		["During 2005, the selection of the contractors as required under this section shall be made by the parties.", "period"],
		["The Superintendent may issue and extend such permit for a term not to exceed December 1, 1999 for such reasons as are equitable.", "window"],
		["By November 15, 2015 and November 15, 2016, the Administrator will record in each source's compliance account the allowances allocated.", "deadline"],
		["Each railroad subject to this part shall submit to the Federal Railroad Administration, Office of Railroad Safety, 1200 New Jersey Avenue SE, Washington, DC 20590, for approval, the railroad's critical incident stress plan no later than 12 months after June 23, 2014.", "deadline"],
		["If structural changes will be undertaken, a recipient shall develop, within six months of July 11, 1988, a transition plan setting forth the steps necessary.", "deadline"],
		["For engines type certificated after January 1, 2023 and prior to May 24, 2024, compliance with this part must be demonstrated no later than August 22, 2024.", "deadline"],
		["For Federal program changes that occur between November 8, 1984 and June 30, 1987, the State program must be modified by July 1, 1989.", "deadline"],
		["(B) Accident years 1988 through 1991. For the 1988, 1989, 1990, and 1991 accident years unpaid losses must be discounted using composite factors.", "period"],
		["The abbreviated report must be submitted by September 30, 2011.", "deadline"],
		["Claims for certified nursery stock must be received by August 7, 2006.", "deadline"],
		["The toxicity study required under paragraph (c)(2) of this section shall be completed and a final report submitted to EPA by January 27, 1991.", "deadline"],
		["Submit the initial design capacity report no later than September 20, 2021.", "deadline"],
		["Any owner subject to a schedule in this paragraph may submit to the Administrator no later than October 1, 1973, a proposed alternative compliance schedule.", "deadline"],
		["Except as provided in paragraph (a)(2) of this section, before October 12, 1988, local education agencies shall inspect each school building that they lease.", "window"],
		["For the control period in 2017, 2018, 2019, or 2020, the Administrator will determine the allocation for each unit.", "period"],
		["On and after June 24, 2005, but prior to December 15, 2006, a railroad shall, at its option, comply with this section or sound the horn.", "window"],
		["(b) Subject to S13.4, for vehicles manufactured on or after September 1, 2010 and before September 1, 2011, the number of vehicles complying with S9.1 shall be not less than 20 percent of:", "window"],
		["Agreements entered into under this section shall expire on February 5, 1992, unless earlier superseded by an agreement.", "self-expiry"],
		["(1) For performance years (or a performance period) beginning in 2014 through 2019, organizations must select a certified vendor to administer the survey.", "window"],
		["(1) By no later than September 1, 2020, each railroad shall declare the designation of each of its existing employees by occupational category.", "deadline"],
		["(1) Within three years of March 4, 1999, you and the other recipients in your state must sign an agreement and submit the agreement to the Secretary for approval.", "deadline"],
		["Within two years of September 21, 1998, all torch cut rail ends in Class 4 track shall be removed; and", "deadline"],
		["Completion of the first exercise of the plan must occur on or before January 12, 2007.", "deadline"],
		["Firms currently using other methods have until November 5, 2004 to update their Outlines of Production.", "deadline"],
		["Contracts may be entered into not later than September 30, 1991.", "deadline"],
		["All collecting handlers shall, prior to August 1, 1976, register with the Egg Board by filing a registration statement.", "deadline"],
		["Claims for trees destroyed must be received within 60 days after February 3, 2012.", "deadline"],
		["All cases sampled shall be disposed of and reported within 95 days of March 31, 1984.", "deadline"],
		["Each holder must submit an Application for Aircraft Re-registration, and the fee required by § 47.17, between October 1, 2010, and December 31, 2013, according to the schedule.", "deadline"],
	])("%s", (text, kind) => {
		expect(kinds(text).map((k) => k[0])).toEqual([kind]);
	});

	test("a schedule item takes its duty from the sentence that opens the list", () => {
		const opens = "(c) Persons required to have a certificate shall submit their manual to the FAA for approval, in accordance with the following schedule:";
		expect(detectText("(1) Class I airports - 6 months after June 9, 2004.", "2026-12-28", [opens])[0]).toMatchObject({ kind: "deadline", date: "2004-12-09" });
		expect(detectText("(1) Class I airports - 6 months after June 9, 2004.", "2004-10-01", [opens])).toEqual([]);
		expect(detectText("(1) Class I airports - 6 months after June 9, 2004.", "2026-12-28", ["(c) An airport is covered if it opened by:"])).toEqual([]);
	});

	test.each([
		"An Initial Notification must be submitted no later than January 20, 2014 or within 120 days after the source becomes subject to the standard.",
		"Such reports must be filed by October 1, 1984 or, if no imports require reports at the time, within 90 days of having imports for which such reports are required.",
		"Any late claim must be submitted on or before August 19, 2002 for trees destroyed on or before August 17, 2001, and within 1 year after the destruction of the trees for trees destroyed after August 17, 2001.",
		"The operator shall submit notification no later than May 15, 1991, or 180 days prior to commencing such discharge.",
		"The revision of the Consumer Price Index which is most consistent with the Consumer Price Index for the calendar year 1989 shall be used.",
		"Waste must continue to be managed in that impoundment because it was infeasible to complete the measures by April 11, 2021.",
		"The amendment changes the first date by which operators must submit annual reports from November 1, 1998 to November 1, 1999.",
		"If you conducted a performance test between March 31, 2011 and February 1, 2016, you may submit a request to use the results.",
		"On or after July 1, 2011, and before July 1, 2013, the interest rate is 3.4 percent on the unpaid balance of the loan.",
		"EPA will implement and enforce a federal plan to ensure that each unit within your state reaches compliance by December 1, 2005.",
		"(c)(1) Prior to January 1, 1996, for all Groups of class I controlled substances, and prior to January 1, 2005, for Group VI controlled substances, no person may produce any substance.",
		"An organization meets the requirements of this paragraph for a taxable year which begins before January 1, 1970, and ends after December 31, 1969.",
		"The applicant shall submit documentary evidence, which includes proof of birth abroad to a citizen parent between May 24, 1934 and December 24, 1952.",
		"The rule revisions adequately addressed the conditions of the interim approval which expires on December 1, 2001.",
		"(b) Before 1984. Work described in paragraph (a) of this section which was done before 1984 is excluded from employment.",
		"(a) Prior to June 30, 1906. An alien who establishes that he entered the United States prior to June 30, 1906.",
		"However, prior to January 1, 1996, for all class I controlled substances, and prior to January 1, 2005, for Group VI controlled substances, only allowances are required to import.",
		"The plan shall provide for these required monitoring stations to be operational by January 1, 2017.",
		"These materials demonstrate that the plan will provide for attainment of the air quality standards for particulate matter by December 31, 1994, in accordance with the Clean Air Act.",
		"If directed by the State, systems must submit for State approval a monitoring plan that identifies one or more sources under § 141.21(a) until March 31, 2016, or under § 141.853 beginning April 1, 2016, and that the system intends to use.",
		"In making this determination, the Secretary will consider the level of expenditures made prior to January 1, 1977, that are related to development of the coal resource which is offered in exchange.",
		"The Director shall issue or deny permits for medium systems no later than May 17, 1994, or, for new sources or existing sources which fail to submit a complete permit application by May 17, 1993, one year after receipt of a complete permit application.",
		"Subsequent elections must be made at three year intervals; the third election must be made by October 1, 1999 and will take effect on January 1, 2000, etc.",
		"The owner or operator of an existing source must comply with the revised requirements published on October 11, 2017 no later than October 11, 2019, with the exception of the following:",
		"If you have an existing affected source you must comply with the applicable emission limitations, and you must have completed all applicable performance tests no later than January 5, 2007, except as noted in paragraph (g) of this section.",
		"The owner or operator of the landfill was not required to submit an annual report under any requirement of this part in any reporting year prior to 2013.",
		"For a net operating loss that arose in a taxable year beginning before January 1, 2018, the base erosion percentage for the taxable year is zero.",
		"Each facility shall provide the agency with a description of its program at least 30 days prior to initiation of the program, or in the case of any program in place before September 4, 1998, not later than October 5, 1998.",
		"The amendment to the State program transferring funds to the General Fund for the 2002-2003 fiscal year is not approved.",
		"More than 60 percent of the hospital's inpatient hospital discharges occurring during its cost reporting period beginning on or after October 1, 1986 and before October 1, 1987, are classified in diagnosis related groups 36 through 74.",
		"Each owner that operates a vessel built between October 12, 2004 and July 12, 2005 shall carry the certificate.",
		"You may delay replacing the engine until 2013 or until the vessel is sold.",
		"Requirements for engines built in 2010 and 2011—(1) Labels.",
		"On or before September 30, 1971, each operator of a surface mine shall establish and maintain a program of instruction and shall publish a copy.",
		"The owner may use equipment that was installed in 2015.",
		"The State must submit data for facilities that were inspected in 2015.",
		"The index must be adjusted by the ratio of the price in 2015.",
		"Vessels must carry the certificate issued in 2015.",
		"No vessel may be used that was built before January 1, 1996.",
		"The agency will use receipts from January 1, 2005 through September 30, 2014 as the baseline.",
		"On or before January 25, 2021, you must be in compliance with the emission limits.",
		"The first such adjustment shall be for calendar year 2019.",
		"The issuance of bills based on the administrative costs of the agency will commence in 1993.",
		"An application, to be complete, must contain valid evidence that the applicant was a permit holder in 1993 or 1994.",
		"If an entity does not have consumption amounts for three years between calendar years 2011 through 2019, the official will take the average of available years.",
		"For applications filed on or after April 1, 1997, and before January 11, 2021, an applicant is subject to the bar only if the alien received the notice required by law.",
		"The agency shall determine these ratios as if the amendments had applied in 1996.",
		"The guaranty agency must repay all reinsurance received on loans involving violations occurring prior to May 1, 1988, for which the agency is ineligible.",
		"In the case of any return for a taxable year of a C corporation that ends on June 30 and begins before January 1, 2026, the first sentence of paragraph (a) of this section shall be applied by substituting “7-month” for “6-month.”",
		"In the case of foreign income taxes paid in a taxable year of the corporation that began before January 1, 2018, with respect to an annual account that was established for an inclusion year, the taxes are treated as group taxes.",
		"A public water system that does not meet all of the criteria for avoiding filtration must provide treatment consisting of both disinfection and filtration by December 31, 2001.",
		"The relevant official will take the average of available years of consumption for calendar years 2011 through 2019;",
		"This requirement does not apply to breakout tanks and does not apply to buried piping in breakout tank areas and pumping stations until December 29, 2003.",
		"For an existing affected source, you must submit the initial notification no later than January 11, 2010, or no later than 120 days after the source becomes subject to this subpart.",
		"For plan development, plan amendments, or plan revisions that were initiated before May 9, 2012, the responsible official may complete the plan under the prior planning regulation.",
		"The Governor will provide the Under Secretary with evidence that the State has complied not later than September 1, 1992, for the first established time period and not later than September 1 for each of the remaining established time periods.",
		"The initial notification for existing sources shall be submitted no later than September 1, 1997, or as specified in § 63.9(b)(2).",
		"The rule revisions adequately addressed the conditions of the interim approval effective on July 25, 1996, and which will expire on December 1, 2001.",
		"A taxpayer who has made an election with respect to expenditures incurred after September 12, 1966, and before January 1, 1970, shall indicate on his return for each taxable year for which he deducts any such expenditures the amount of the deduction.",
		"A water system may use the monitoring data from the last compliance monitoring period that began between June 2000 and December 8, 2003.",
		"Systems must be updated each year no later than July 1, 2018 or the anniversary of the update.",
		"The marketing year beginning on June 1, 2024, is the first marketing year.",
		"Packages manufactured before January 1, 2015 must be modified when they are repaired.",
		"During 1963, and until the Secretary of the Interior determines otherwise, the community is permitted to operate one trap per site.",
		"For any State Exchange with an annual open enrollment period that began before November 1, 2023, and ended before January 15, 2024, that Exchange may continue to begin open enrollment before November 1.",
		"Compliance with paragraph (a)(1) for providers with 100,000 or fewer subscriber lines is required as of October 10, 2024, and for all other providers is required as of April 10, 2024, except that labels in portals will not be required for all providers until October 10, 2024.",
		"Use the values listed in Table 2-1 or Table 2-2; For a new turbine, if a default value was previously selected, that value may be used until March 31, 2003;",
		"For any affected farmer that exceeded 3 months of payments before December 13, 2021, no further payments will be made for the same loss.",
		"Covered airlines shall file a petition requesting a waiver on or before October 1, 1998, or on or before beginning service between that country and the United States.",
		"Motor carriers operating trailers have until June 1, 2001, to comply with the requirements of this section.",
		"For those persons that have only one airplane of a listed model, the airplane must be modified no later than December 26, 2017.",
		"States shall have access to a complete collection of the data elements on all public roads by September 30, 2026.",
		"The organization will not receive additional or catch-up payments for performance year 2025.",
		"Compliance with this section is required by December 19, 2024, except that for small operators compliance is not required until March 19, 2025.",
		"The press is required to convert to water-based ink, or be controlled by the oxidizer if the press is not converted by March 1, 1996.",
		"If your farm was in operation on or before August 16, 2002, you must maintain your Plan, but must amend it, if necessary, and implement the amended Plan on or before May 10, 2013.",
		"With respect to gifts made before 1977, a credit is allowed against the estate tax for gift tax paid on property subsequently included in the decedent's gross estate.",
		"If a 12-month period in the study period begins after December 31, 2019, and before January 1, 2023, the probability of death is determined from the standard table.",
		"This paragraph (a) also applies to adjustments involving issues other than valuation for gifts made prior to August 6, 1997.",
		"No later than December 6, 2018, each railroad shall adopt and comply with operating rules requiring crewmembers to determine the status of the doors.",
		"This paragraph applies to the election to have section 422A apply to certain options granted before 1981.",
		"For FY 2008 payments, the operation must have submitted a contract by October 1, 2009 and for FY 2009 the contract must have been submitted by the month for which payment is first sought.",
		"When calculating the total rent adjustments, any special adjustments granted under 24 CFR 882.410(a)(2) during the period from October 1, 1979 to May 31, 1991, will be deducted.",
		"The agency will extend a Participant's program term by one year if the concern was a Participant on March 13, 2020, and continued its participation through January 13, 2021.",
		"The owner shall prepare a maintenance plan no later than the compliance date, except for electroplaters in California which have until January 25, 1998.",
		"During its cost reporting period beginning on or after October 1, 1986 and before October 1, 1987, more than 30 percent of the hospital's total revenues is derived from outpatient services.",
		"Every owner of a container shall have the container approved, except that existing containers need not be approved until September 6, 1982.",
		"This section prescribes the rules under which the collective will provide certain information in its annual report, and a one-time written update regarding the collective's operations in 2021.",
		"The report shall cover vehicles registered by September 30, 2011.",
		"Vessels documented by September 30, 2011 must file each year.",
		"Submit the report for facilities built before September 20, 2021.",
		"In 2009, 2010, and 2011 the agency found that the limits are met.",
		"The rule does not apply until the State approves it after January 1, 2010.",
		"This part does not apply to tanks built until January 1, 1990, and each year after.",
		"The permit shall expire on the date shown, but not before January 1, 1996.",
	])("not listed: %s", (text) => {
		expect(kinds(text)).toEqual([]);
	});
});

test("a span of named years ends with its last year", () => {
	expect(detectText("(ii) For CY 2010 through CY 2018, the update is the Consumer Price Index.", "2026-12-28")[0]).toMatchObject({ kind: "window", dateText: "CY 2018", date: "2018-12-31" });
	expect(kinds("For CY 2009 and for subsequent calendar years, the conversion factor is reduced by 2.0 percentage points.")).toEqual([]);
});

test("of two spans written side by side, the later one ends the passage", () => {
	expect(detectText("For taxable years beginning before January 1, 1954, and for taxable years beginning after December 31, 1953, and ending before August 17, 1954, the tax shall be computed under chapter 1.", "2026-12-28")[0]).toMatchObject({ kind: "window", dateText: "August 17, 1954" });
});

test("a span that follows without its own \"for\" also ends the passage later", () => {
	expect(detectText("For taxable years beginning before January 1, 1994, and taxable years beginning on or after January 1, 1997, and before August 18, 1998, the treatment of distributions must be determined in a reasonable manner.", "2026-12-28")[0]).toMatchObject({ kind: "window", dateText: "August 18, 1998" });
});

test("a year counted from a date runs out a year later", () => {
	const text = "Owners must dispose of such metal not later than one year from April 1, 2026.";
	expect(detectText(text, "2026-12-28")).toEqual([]);
	expect(detectText(text, "2027-05-01")[0]).toMatchObject({ kind: "deadline", date: "2027-04-01", why: "The passage sets a one-time deadline within one year of April 1, 2026. That time has passed." });
});

describe("forms agencies later removed as obsolete", () => {
	test.each([
		["(b) The provisions of this section do not apply on and after May 24, 2003.", "self-expiry"],
		["This section shall not apply after December 31, 1999.", "self-expiry"],
		["The provisions of this section cease to apply on March 1, 2010.", "self-expiry"],
		["Notification requirements resulting from donors tested before February 20, 2008 will expire on August 24, 2015.", "self-expiry"],
		["(1) Taxable years beginning before January 1, 1997. An S corporation adjusts basis as follows.", "window"],
		["(a) Explosives transaction record for distribution of explosive materials prior to May 24, 2003. (1) A licensee shall not distribute explosive materials to any person, unless he records the transaction.", "window"],
		["(2) Cost reporting periods beginning before October 1, 1997. The amount is the lesser of the two limits.", "window"],
		["(a) Prior to January 1, 1988, the special (occupational) tax rates were as follows:", "window"],
		["(a) Explosives transaction record for distribution of explosive materials prior to May 24, 2003. A licensee shall record each transaction.", "window"],
		["A taxpayer engaged in a business on January 1, 1988, shall pay an increased special tax for the period January 1, 1988, through June 30, 1988.", "window"],
		["In such cases, the individual may continue to receive those payments by check through February 28, 2013;", "window"],
		["A pharmacy in operation when the law becomes effective must make the notifications required in this section on or before May 13, 2009.", "deadline"],
	])("%s", (text, kind) => {
		expect(kinds(text).map((k) => k[0])).toEqual([kind]);
	});

	test("a heading is quoted together with the text it opens", () => {
		const text = "(a) Taxable years beginning before May 24, 2003. Each person must file the form. More follows.";
		expect(detectText(text, ASOF)[0].sentence).toBe("(a) Taxable years beginning before May 24, 2003. Each person must file the form.");
	});

	test.each([
		"(a) Vessels built before January 1, 1975. Each vessel must carry a fire pump.",
		"(a) Mines opened before 1980. The operator must keep a map.",
		"(B) Sales in taxable year prior to January 1, 1987. The basis of an installment obligation shall equal zero.",
		"(iv) Specified payments arising in taxable years beginning before January 1, 2018. Section 267A does not apply to such a payment.",
		"(vii) Business interest carried forward from taxable years beginning before January 1, 2018. Any such interest is excepted.",
		"(3) Other changes will be considered minor provided they comply with this section and provided, until October 1, 2000, proposed changes to translator stations will be considered minor only if the contour is unchanged.",
		"(a) Licenses issued prior to May 24, 2003. Any person who intends to engage in business shall file an application.",
		"This section does not apply to a loan made after December 31, 1999.",
		"This paragraph does not apply after the applicant files, or after December 31, 1999, to small firms.",
		"Prior to January 1, 1988, the partnership was publicly traded.",
		"(c) Act of 1973.",
		"The permit will expire on December 31, 1999, unless renewed.",
		"(1) Contracts awarded before July 1, 1984, and options exercised later.",
		"(d) Transfers made before June 2, 1924. If an interest in property was transferred by a decedent, it is included.",
		"(b) Installment payments from sales before May 7, 1997. The amount of gain is determined as follows.",
		"(1) Records transferred to National Archives prior to September 27, 1975. These records are deemed to be maintained by the Archives.",
		"(2) Applications filed before April 1, 1997. A judge shall not grant asylum to an applicant who was convicted.",
		"(5) Taxable years beginning before January 1, 2012. See § 1.45-1 as contained in 26 CFR part 1, revised April 1, 2014.",
		"(iii) Services furnished in periods beginning before July 1, 1998. For services furnished in subsequent periods, see § 413.350.",
		"This section is applicable to deposits made on or after October 1, 2001, except that paragraph (b) of this section does not apply after December 31, 2010.",
		"From December 28, 2018 to December 31, 2019, a Bank shall comply with either rule, and on and after January 1, 2020, a Bank shall comply with § 1291.15.",
		"(i) Loans made before September 1, 2004. A payee is not required to report payments of loan origination fees.",
		"(d) Alternative basic monthly rate for death occurring prior to January 1, 1993. The rate will be the amount specified in 38 U.S.C. 1311(a)(3).",
		"(ii) Evidence that hospice-type services were furnished to patients on or before January 1, 1983.",
		"(ii) Those persons who held part-time permits prior to January 1, 1978.",
		"New test (ADLT) means an ADLT for which payment has not been made under the fee schedule prior to January 1, 2018.",
		"(f) Transition rules for taxable years beginning before December 31, 1990. For transition rules, see 26 CFR 1.904(f)-13T as it appeared in the Code of Federal Regulations revised as of April 1, 1990.",
		"Penalties will not be imposed for a failure to provide information for a trust that has a start-up date on or after August 13, 1998 and on or before January 24, 2006, if records are lost.",
		"(1) Taxable years beginning before January 1, 1967. For rules applicable to these years, see 26 CFR 1.952-1(b)(1) (Revised as of April 1, 1975).",
		"(4) Be serving as a laboratory director and must have previously qualified or could have qualified under regulations published at 55 FR 9538, on or before February 28, 1992; or",
		"The construction of the enlargement must have been substantially completed before April 20, 1977.",
		"Records shall be retained through December 15, 1988, after which records over 20 years of age may be discarded.",
		"(4) An HIO that arranges for services and became operational before January 1986.",
		"(b) Treatment consistent with treatment for taxable years prior to 1954. The taxpayer must continue the treatment.",
		"(2) The Exposure Control Plan required by paragraph (c) of this section shall be completed on or before May 5, 1992.",
		"(d) For calendar years 2011 through and including 2029, the income ranges are as follows:",
		"(b) Permits with an effective date prior to August 26, 2013. A person may not obtain renewal of such a permit.",
		"(B) Accident years 1988 through 1991. For these accident years unpaid losses must be discounted using composite discount factors.",
		"(e) Series of payments beginning before January 1, 1993. The determination takes all payments into account.",
		"(1) Last 12 month cost reporting period ending on or before December 31, 1990. The intermediary uses this period as the base period.",
		"(3) Taxable years beginning before January 1, 1958. The term “preceding taxable year” does not include any taxable year beginning before January 1, 1958.",
		"(c) Sections 609.3 and 609.4 shall not apply to any Applications submitted, or entered into, as applicable, on or before December 31, 2007; provided, that DOE accepted them.",
		"Except for elections for 1984, the election must be filed prior to the end of the calendar year with respect to which it is made; elections for calendar year 1984 must be filed prior to February 26, 1985.",
		"See § 1.6038B-1T for transfers occurring prior to July 20, 1998.",
		"However, see § 1.857-2(a)(5), with respect to a net operating loss sustained in a taxable year ending before January 1, 1976.",
		"Section 1.911-8 provides a reference to rules applicable to taxable years beginning before January 1, 1982.",
		"(3) Applicability of this section to taxable years beginning before January 1, 2023.",
		"(5) Treatment of excess limitation from taxable years beginning before January 1, 2018.",
		"§ 1.41-8 Alternative incremental credit applicable for taxable years beginning on or before December 31, 2008.",
	])("not listed: %s", (text) => {
		expect(kinds(text)).toEqual([]);
	});
});
