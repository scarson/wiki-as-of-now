// ABOUTME: Tests for the clause patterns that read how a past date limits its sentence.
// ABOUTME: Sentences are made up; each expired shape is paired with a close one that is still a live rule.
import { describe, expect, test } from "vitest";
import { detectText } from "../src/detect.ts";

const ASOF = "2026-12-28";
const kinds = (s: string) => detectText(s, ASOF).map((f) => [f.kind, f.date]);

describe("listed", () => {
	test.each([
		["Until August 5, 2010, the agency gives priority consideration to an entity that meets either condition.", "window", "2010-08-05"],
		["25Until October 1, 2007, this material may be offered for transportation in the earlier packaging.", "window", "2007-10-01"],
		["Effective August 1, 1998 through December 31, 2007:", "window", "2007-12-31"],
		["Notwithstanding the above, at any time on or after November 17, 1982, and on or before April 14, 1983, the applicants may request the Administrator to resolve the conflict.", "window", "1983-04-14"],
		["The model shall be effective from January 1, 1995 through December 31, 1997.", "window", "1997-12-31"],
		["Such other containers may be approved: Provided, That for the period June 1, 1998, through August 15, 1998, master containers may be used if they are marked.", "window", "1998-08-15"],
		["Regulatory requirements in effect on April 1, 1988 are applicable until May 31, 1989.", "window", "1989-05-31"],
		["The agency is staying the enforcement of the following paragraphs until November 1, 1994.", "window", "1994-11-01"],
		["Enforcement of this requirement is suspended until November 1, 1994.", "window", "1994-11-01"],
		["The Secretary may at any time before April 28, 1973, by rule promulgate as a standard any national consensus standard.", "window", "1973-04-28"],
		["The agency shall honor such requests, but only for fiscal years beginning before January 1, 1987.", "window", "1987-01-01"],
		["No enforcement action will be taken against a plan based on a violation that occurs before April 1, 1998.", "window", "1998-04-01"],
		["Time-limited tolerance. A tolerance to expire on October 18, 1999, is established for the combined residues of the fungicide.", "self-expiry", "1999-10-18"],
		["The information collection approval expires December 31, 1999.", "self-expiry", "1999-12-31"],
		["The Secretary may designate up to three rural zones prior to December 31, 1996.", "deadline", "1996-12-31"],
		["An interim training schedule will be initiated by April 1, 1974.", "deadline", "1974-04-01"],
		["State regulations equivalent to the federal provisions will be revised by April 1, 1979, to show coverage of the public sector only.", "deadline", "1979-04-01"],
		["Initial plans for fiscal year 1983 must be developed by January 30, 1983.", "deadline", "1983-01-30"],
		["A certificate must be furnished no later than June 1, 1997.", "deadline", "1997-06-01"],
		["The tiers are subject to petitions for review by affected employees, if filed prior to June 1, 1990.", "deadline", "1990-06-01"],
		["Any subgrant may be renewed if a new agreement is submitted for approval to the Corporation by January 15, 1984.", "deadline", "1984-01-15"],
		["No later than January 2, 1991, persons who had filed appeals may file additional pleadings to supplement those appeals.", "deadline", "1991-01-02"],
		["Based on a needs assessment, to be completed by January 1, 1980, the programs shall be included in the budget request.", "deadline", "1980-01-01"],
		["The projected date for publishing a notice of proposed opening of tapes in that group is August 1, 1997.", "promise", "1997-08-01"],
		["Appropriations for fiscal years 1987 through 1990 under both programs will be allotted in accordance with the formula.", "period", "1990-09-30"],
		["During the years 1995 through 1999 inclusive, no fee shall be required to be paid with respect to emissions from any affected unit.", "period", "1999-12-31"],
		["Carryover shall not be added to any area's limit in the 2020 and 2021 herring fishing years.", "period", "2022-12-31"],
		["Hops (Humulus lupulus) until January 1, 2013.", "window", "2013-01-01"],
		["Streptomycin, for blight control in apples and pears only until October 21, 2014.", "window", "2014-10-21"],
		["The provisions of paragraph (h)(2) of this section will no longer be applied after June 21, 2014.", "self-expiry", "2014-06-21"],
		["A credit union may take until October 20, 2011 to divest itself from a company engaged in other activities.", "deadline", "2011-10-20"],
		["This temporary exemption from the requirement of a tolerance expires and is revoked on December 31, 2015.", "self-expiry", "2015-12-31"],
		["This section does not apply to hold harmless payments under section 8003(e) for fiscal year 1995.", "period", "1995-09-30"],
		["(i) For the 2013 fishing year—147,115 lb (66,730 kg), gutted weight.", "period", "2014-12-31"],
		["For contracts that cover calendar years 2013 and 2014, funds are available at an enhanced rate of 100 percent.", "period", "2014-12-31"],
	])("%s", (s, kind, date) => expect(kinds(s)).toEqual([[kind, date]]));
});

test("allotments for a run of years are named whole", () => {
	expect(kinds("Allotments for fiscal year 1982 through fiscal year 1984 may be held available for the next year.")).toEqual([["period", "1984-09-30"]]);
});

describe("not listed", () => {
	test.each([
		"Until August 5, 2010, the agency gave priority to these entities.",
		"The rule in effect from January 1, 1995 through December 31, 1997, governs violations that occurred in that time.",
		"A vessel built at any time on or after November 17, 1982, and on or before April 14, 1983, must carry two rafts.",
		"A permit that expires on October 18, 1999, is renewed under the rules of this part.",
		"If the approval expires December 31, 1999, the holder must apply again.",
		"The Secretary may designate a person who was trained prior to December 31, 1996.",
		"The system will be operated by a person certified by April 1, 1974.",
		"The program must be developed and maintained by April 1, 1974.",
		"A patent may be extended if the application was filed prior to June 1, 1990.",
		"No later than January 2, 1991, the operator may begin to meet the lower limit.",
		"Costs for fiscal years 1987 through 1990 are the base for the index.",
		"The date for opening the tapes is August 1, 1997, for persons who later claim ownership.",
		"Requirements in effect on April 1, 1988 are applicable to units built until May 31, 1989.",
		"The baseline shall not include emissions in 1995.",
		"(iii) For the 2015 and subsequent fishing years—157,692 lb (71,528 kg), gutted weight.",
		"Records of each sale, kept until January 1, 2013.",
		"Products not approved until January 1, 2013.",
		"This section does not apply to payments made for fiscal year 1995 and later years.",
		"For the 2013 fishing year and thereafter—147,115 lb, gutted weight.",
		"For contracts that cover calendar years 2013 and later, funds are available at an enhanced rate.",
		"The owner may take until sunset on June 1 of each year, beginning June 1, 2011, to comply.",
		"The earlier method will no longer be applied to vehicles built after June 21, 2014.",
		"Where forfeiture was declared, the Secretary may pay any part of the benefits to the dependents provided the decision to apportion was authorized prior to September 2, 1959.",
		"The corporation shall make an alternative designation in writing at the time of issuance, or, in the case of common stock issued on or before June 2, 1981, by August 3, 1981.",
		"An applicant may request a change of gear designation based on a significant investment in converting a vessel or purchasing gear on or before February 7, 1998, and making a harvest with that gear on or before December 31, 1998.",
		"With the exception of the provisions of subpart 66.10, which are valid until December 31, 2003, aids to navigation must be in accordance with the federal system.",
		"Must be issued as part of a lease sale held after January 1, 2001, and before April 1, 2004;",
		"No interest shall be paid, for any period before March 16, 1960, on any overpayment of the tax imposed for 1957.",
		"No election under this paragraph may be made before January 1, 2018.",
		"An application will be deemed received on the receipt date, except that if it is received before December 28, 2020, the application will be deemed received on that day.",
		"To submit immunity requests and to seek or, for the period from June 17, 2011 through December 19, 2012, to issue orders that may be necessary to the public interest.",
		"Any trophy taken in the Northwest Territories, Canada, between December 21, 1972, and April 30, 1994, may be issued an import permit.",
		"Identity must be coded in accordance with the first code set and the second value set, up until the adoption of this standard expires January 1, 2026.",
		"Amounts may be withheld with respect to more than $3,600 of wages received during the calendar year 1954, and with respect to more than $4,200 of wages received during a calendar year after 1954.",
		"Refund amounts must be paid by December 31 of the year in which the report is sent, except that refund amounts for quarters in 2023 must be paid no later than February 28, 2025.",
		"All assessments collected during 2019 shall be final.",
		"Subject to the condition that no benefits may be paid for any period prior to December 1, 2001:",
		"Existing units that cannot make the demonstration must close by October 9, 1996, in accordance with § 258.60 and conduct post-closure activities in accordance with § 258.61.",
		"Reasonable charges for services must be determined related to costs and charges prior to July 1, 1973, in accordance with the regulations.",
		"Beginning with allotments for fiscal year 1994, a maximum of 10 percent of the amount payable may be held available for the next fiscal year.",
		"In 2024, the benefit will be $40 per month for each eligible child, and will be adjusted in subsequent years to reflect changes in the cost of food.",
		"Licensed importers may dispose of records of sale or other disposition of firearms prior to December 16, 1968.",
		"A taxpayer may elect to apply these provisions to transfers occurring after October 11, 1990 and on or before May 13, 1991.",
		"The repayment plan shall only apply to loans made before July 1, 2026.",
		"The provisions of this paragraph will apply to an overpayment identified by December 31, 2020.",
		"In 1994, the Department issued official guidance saying that arenas must provide patrons with a line of sight.",
		"Permit numbers 33-15A and 34-23, date issued December 1, 1988, and date expires December 1, 1990.",
		"Funds used to provide services in FY 1994 and in subsequent years will be reimbursed at 75 percent.",
		"All drills and such other equipment as the Secretary may designate on or before May 30, 1970, which are used in the mine shall be permissible.",
		"State agencies shall apply the job search provisions of this rule to new applicants no later than January 2, 1985.",
	])("%s", (s) => expect(kinds(s)).toEqual([]));
});
