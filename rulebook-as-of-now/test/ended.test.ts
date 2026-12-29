// ABOUTME: Tests for passages that still give work to an abolished agency or set rules for an ended program.
// ABOUTME: The table here is a small stand-in; the real one is data/ended.json, each row with an official proof.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { endedMatcher, type Ended } from "../src/ended.ts";

const row = (type: Ended["type"], name: string, ended: string, aliases: string[] = []): Ended => ({ type, name, aliases, ended, what: `${name} ended.`, proofTitle: "Public Law 1-1", proofUrl: "https://www.govinfo.gov/x", quote: "ended" });
const find = endedMatcher([
	row("agency", "Interstate Commerce Commission", "1996-01-01", ["ICC"]),
	row("agency", "General Accounting Office", "2004-07-07"),
	row("agency", "Office of Thrift Supervision", "2011-10-19", ["OTS"]),
	row("program", "semiautomatic assault weapon", "2004-09-13", ["semiautomatic assault weapons"]),
	row("program", "AFDC", "1997-07-01"),
	row("program", "Job Training Partnership Act", "2000-07-01", ["JTPA"]),
	row("program", "North American Free Trade Agreement", "2020-07-01", ["NAFTA"]),
	row("agency", "Farmers Home Administration", "1994-10-13", ["FmHA"]),
	row("agency", "Financial Management Service", "2012-10-07"),
	row("agency", "Employment Standards Administration", "2009-11-08"),
	row("program", "National SMART Grant", "2011-07-01"),
]);
const names = (t: string, asOf = "2026-12-28") => find(t, asOf).map((f) => f.name);

describe("an ended agency or program that a passage still relies on", () => {
	test.each([
		["The question will be submitted to the Interstate Commerce Commission for determination.", "Interstate Commerce Commission"],
		["The Interstate Commerce Commission is hereby authorized and directed upon request of the Board to determine the issue.", "Interstate Commerce Commission"],
		["Payment shall be obtained by forwarding Standard Form 1145 to the Claims Division, General Accounting Office.", "General Accounting Office"],
		["(b) A savings association must notify the Director of the Office of Thrift Supervision before closing.", "Office of Thrift Supervision"],
		["(a) Prohibition. No person shall manufacture, transfer, or possess a semiautomatic assault weapon.", "semiautomatic assault weapon"],
		["The State must provide Medicaid to individuals who would be eligible to receive AFDC.", "AFDC"],
		["A NAFTA country and its exporters must keep the certificate for five years.", "North American Free Trade Agreement"],
		["The employee may do this by filing a complaint with the Department of Labor, Employment Standards Administration, Wage and Hour Division.", "Employment Standards Administration"],
		["Any applicant shall obtain from the appropriate county office of the General Accounting Office a certificate showing the acreage.", "General Accounting Office"],
		["The State shall operate the Job Training Partnership Act program and report each year.", "Job Training Partnership Act"],
		["A dealer who holds a semiautomatic assault weapon shall, prior to closing the business, transfer it to a licensee.", "semiautomatic assault weapon"],
		["Income received under the Job Training Partnership Act, including wages, shall be exempt from levy.", "Job Training Partnership Act"],
	])("%s", (text, name) => expect(names(text)).toEqual([name]));

	test("carries the day it ended, the sentence and the proof", () => {
		const text = "Intro. Each carrier must file with the Interstate Commerce Commission. End.";
		expect(find(text, "2026-12-28")[0]).toMatchObject({ date: "1996-01-01", trigger: "Interstate Commerce Commission", sentence: "Each carrier must file with the Interstate Commerce Commission.", offset: 7, proofUrl: "https://www.govinfo.gov/x" });
	});
});

describe("mentions that do not rely on it", () => {
	test.each([
		"Records of the former Interstate Commerce Commission must be kept by the Board.",
		"The system of accounts prescribed by the Interstate Commerce Commission is described in part 1201.",
		"The Surface Transportation Board, successor to the Interstate Commerce Commission, must approve the plan.",
		"Orders issued by the Office of Thrift Supervision before July 21, 2011, shall remain in effect.",
		"(4) The Director of the Office of Thrift Supervision;",
		"The payment may not exceed the AFDC payment standard in effect as of July 16, 1996.",
		"The Interstate Commerce Commission was abolished and its functions must be read as those of the Board.",
		"Those parties shall be deemed to have waived confidentiality within the meaning of § 181.121 for NAFTA transactions or within the meaning of § 182.2 for USMCA transactions.",
		"The preceding sentence shall not apply to projects acquired from the Office of Thrift Supervision under the Act.",
		"Individuals authorized to sign under the Job Training Partnership Act (78 Stat. 197, as amended), 16 U.S.C. 779 through 779f, or the Sport Fish Act may likewise sign project documents.",
		"The program shall follow the BICC manual.",
		"Each State shall keep the records of AFDC payments made prior to July 1997.",
		"Each notice shall adhere to the principle set forth in § 181.121 for NAFTA transactions or § 182.2 for USMCA transactions.",
		"A certification must contain a description of Job Training Partnership Act, title I, programs, the Interagency Placement Program, and the Reemployment Priority List.",
		"The employee must be given a release for referral to the State unit established under title I of the Job Training Partnership Act and potential public or private sector employers.",
		"A child may not be denied aid, regardless of whether she attends school (unless she is required to participate in the AFDC program) or makes satisfactory grades.",
		"Agencies shall coordinate such services with programs provided by the Job Training Partnership Act and with the State agency administering the State law.",
		"The operating entity must ensure a strategy which takes into account assessments, including the TANF assessment and any JTPA assessment.",
		"Where property is acquired under JTPA, the recipient shall include such covenant in the instrument recording any subsequent transfer.",
		"Grantees shall arrange for local linkages with educational systems, JTPA and other employment and training programs.",
		"Programs will be coordinated with programs under the Wagner-Peyser Act, the Job Training Partnership Act, and other employment and training programs.",
		"Pursuant to section 508 of the Rehabilitation Act, as amended by the Job Training Partnership Act, all supplies must comply with the standards.",
		"The offeror shall list foreign end products as defined in the clause entitled “Buy American Act—North American Free Trade Agreement—Israeli Trade Act.”",
		"This appendix may be cited as the NAFTA Rules of Origin Regulations.",
		"The Association is authorized to guarantee the timely payment of securities backed by mortgages which are insured or guaranteed by FHA, FmHA or VA.",
		"To receive payment, an applicant granted an award under the Act must submit to the Financial Management Service of the Department the itemized statement.",
		"(2) Evidence of a lease must be provided (lease on a site for a public facility will be in accordance with FmHA Instruction 1942-A).",
		"The recipient may substitute evidence establishing that the person qualifies under another program having income criteria at least as restrictive, such as Job Training Partnership Act (JTPA) programs.",
		"The institution shall restore the amount to the institution's Federal Pell Grant, ACG, National SMART Grant, TEACH Grant, FSEOG, or LEAP amount.",
		"Prior invention may not be established under this section in any country other than the United States, a NAFTA country, or a WTO member country.",
		"Financial Institution means a lender which may be a bank, or other issuer regulated by the Federal Deposit Insurance Corporation, the Office of Thrift Supervision, the Credit Union Administration, or the Comptroller of the Currency.",
		"For purposes of this part, the payment will be described as the “AFDC payment.”",
		"Point of entry may include reception through a center established pursuant to the Job Training Partnership Act, or through any other method.",
		"A good of an AFDC or TANF country may be marked by means of a tag.",
		"A family that receives TANF or AFDC must report income.",
		"The authority may be exercised by the Deputy Attorney General or by the Director, Office of Thrift Supervision, but may not be further delegated.",
		"Accounts must be insured by the Federal Deposit Insurance Corporation, Office of Thrift Supervision, or the National Credit Union Administration.",
		"The question shall be determined without regard to rules under the accounts prescribed by the Interstate Commerce Commission.",
		"A judge shall not be employed by the Interstate Commerce Commission.",
		"The requirement shall not apply to functions derived from the Interstate Commerce Commission.",
		"The Federal Reserve Board or Office of Thrift Supervision determines that the registrant controls the institution and may act.",
	])("%s", (text) => expect(names(text)).toEqual([]));

	test("nothing is listed before the end date", () => {
		expect(names("The question will be submitted to the Interstate Commerce Commission.", "1995-06-01")).toEqual([]);
	});
});

describe("the published table", () => {
	const rows = JSON.parse(readFileSync("data/ended.json", "utf8")) as Ended[];
	test.each(rows.map((r) => [r.name, r] as const))("%s has a day, a sentence and an official quote", (_name, r) => {
		expect(r.ended).toMatch(/^\d{4}-\d\d-\d\d$/);
		expect(r.what.endsWith(".")).toBe(true);
		expect(r.quote.length).toBeGreaterThan(15);
		expect(new URL(r.proofUrl).hostname).toMatch(/(?:govinfo|federalregister|ecfr)\.gov$/);
	});
	test("no name appears twice", () => expect(new Set(rows.map((r) => r.name)).size).toBe(rows.length));
});
