// ABOUTME: Tests for reading, from an agency's own final rule, which CFR text it removed as obsolete.
// ABOUTME: Also covers deciding whether a frozen passage is really gone from a later copy.
import { describe, expect, test } from "vitest";
import { goneFrom, namedRemovals } from "../src/removals.ts";

describe("namedRemovals", () => {
	const names = (t: string) => namedRemovals(t).map((r) => `${r.section}${r.label}`);
	test.each([
		["Section 555.201 is being amended to remove and reserve paragraph (e) as the application of this paragraph is obsolete.", ["555.201(e)"]],
		["(10) delete Section 25.262(b) to eliminate an operational requirement made moot;", ["25.262(b)"]],
		["OCSE proposed removing Sec. 307.30 because this section is outdated.", ["307.30"]],
		["Sections 555.41, 555.49, and 555.125 are being amended to remove and reserve paragraph (a) in each of these sections as the information in those paragraphs is obsolete.", ["555.41(a)", "555.49(a)", "555.125(a)"]],
		["Sections 478.40, 478.40a, and 478.119 are being removed and reserved as they are no longer effective.", ["478.40", "478.40a", "478.119"]],
		["We are removing §§ 412.64(d)(3)(i) and 412.64(k) because those deadlines have passed.", ["412.64(d)(3)(i)", "412.64(k)"]],
		["This final rule amends § 10.5. We remove paragraph (b)(2), which has expired.", ["10.5(b)(2)"]],
	])("%s", (text, expected) => {
		expect(names(text)).toEqual(expected);
	});

	test.each([
		"Section 12.4 is revised to update the address.",
		"The commenter said the list in § 12.4 was obsolete and asked for a new one.",
		"We are not removing § 12.4, which is not obsolete.",
		"One commenter asked us to remove § 12.4 as obsolete.",
	])("not a removal by the agency: %s", (text) => {
		expect(names(text)).toEqual([]);
	});

	test("keeps the agency's sentence as evidence", () => {
		expect(namedRemovals("Background. We are removing § 7.2 because it is obsolete. More.")[0].sentence).toBe("We are removing § 7.2 because it is obsolete.");
	});
});

describe("goneFrom", () => {
	const later = ["(a) Each applicant must file Form 10 with the regional office each year.", "(b) Fees are listed in the schedule."];
	test("a passage with no close match is gone", () => {
		expect(goneFrom(later)("(c) Applications for 1998 must be filed by June 1, 1998.")).toBe(true);
	});
	test("the same words under another label are still there", () => {
		expect(goneFrom(later)("(d) Fees are listed in the schedule.")).toBe(false);
	});
	test("a lightly edited passage is still there", () => {
		expect(goneFrom(later)("(a) Each applicant must file Form 10 with the district office each year.")).toBe(false);
	});
});
