// ABOUTME: Tests for finding cross-references to CFR sections and parts that no longer exist.
// ABOUTME: The index here is a made-up miniature rulebook; the real one is built from the downloaded CFR.
import { describe, expect, test } from "vitest";
import { buildIndex, findDeadReferences, type RulebookIndex } from "../src/references.ts";

const sec = (title: number, part: string, section: string, reserved = false) => ({ title, part, section, reserved, type: "SECTION" as const });
const index: RulebookIndex = buildIndex(
	[
		sec(40, "52", "52.21"), sec(40, "52", "52.24", true), sec(40, "60", "60.1"), sec(40, "60", "60.14a"), sec(40, "60", "60.5-60.9", true),
		sec(26, "1", "1.401(k)-1"), sec(26, "1", "1.61-1"), sec(41, "301-10", "301-10.1"), sec(29, "1910", "1910.1001"), sec(26, "1", "1.401(a)(9)-4"), sec(26, "31", "31.3121(a)(5)-1T"),
		sec(43, "3170", "3175.30"), sec(43, "3170", "3175.31"),
	],
	[
		{ title: 40, part: "52", reserved: false }, { title: 40, part: "60", reserved: false }, { title: 40, part: "61", reserved: true },
		{ title: 26, part: "1", reserved: false }, { title: 41, part: "301-10", reserved: false }, { title: 29, part: "1910", reserved: false },
		{ title: 26, part: "31", reserved: false }, { title: 43, part: "3170", reserved: false },
	],
);
const dead = (text: string, title = 40, part = "52") => findDeadReferences(text, { title, part }, index).map((r) => r.target);

describe("references to something that is gone", () => {
	test.each([
		["see § 52.99T(b)", ["40 CFR 52.99T"]],
		["as required by § 52.99.", ["40 CFR 52.99"]],
		["see § 52.24(b) of this part", ["40 CFR 52.24"]],
		["under §§ 52.21 and 52.77(a)(1)", ["40 CFR 52.77"]],
		["under 29 CFR 1910.77", ["29 CFR 1910.77"]],
		["requirements of 40 CFR part 61 apply", ["40 CFR part 61"]],
		["requirements of 40 CFR part 77 apply", ["40 CFR part 77"]],
		["a source under part 77 of this chapter", ["40 CFR part 77"]],
		["according to § 60.7", ["40 CFR 60.7"]],
		["under 26 CFR 1.401(a)(9)-7(b)", ["26 CFR 1.401(a)(9)-7"]],
		["under 43 CFR 3175.99", ["43 CFR 3175.99"]],
		["parts 52-61 of this chapter", []],
		["The provisions of §§ 52.90 through 52.99 apply", ["40 CFR 52.90"]],
		["The provisions of §§ 52.21, 52.90, and 60.1 apply", ["40 CFR 52.90"]],
	])("%s", (text, expected) => expect(dead(text)).toEqual(expected));
});

describe("references that are not listed", () => {
	test.each([
		"see § 52.21(a)(2)(i) and § 60.14a(b)",
		"under 26 CFR 1.401(k)-1(a)(2) or 26 CFR 1.61-1",
		"under 41 CFR 301-10.1 and 41 CFR part 301-10",
		"under former § 52.99",
		"the following shall apply in lieu of § 52.99 of this part",
		"this section shall apply in lieu of the definitions in § 52.99:",
		"an agency may appoint without regard to the requirements of parts 60 and 77 of this chapter",
		"opportunity for a hearing notwithstanding any provisions to the contrary of 40 CFR 52.98, 52.99(b), and 52.21",
		"See § 52.99T(f) (revised as of April 1, 2009). A taxpayer may elect to apply § 52.99T.",
		"securities, as defined in § 52.99(d)(2) as of April 15, 1992, may be considered",
		"Reduction of term of agreements filed under §§ 52.98(c)(3) or 52.99(g)(2)(i).",
		"certifies that the group is applying § 52.99T to all transactions",
		"shall be subject to all regulations except §§ 52.21, 52.99, and 60.1, unless told otherwise",
		"shall be made in accordance with this section and not 40 CFR 52.99.",
		"eligible for benefits under this part or part 77 of this chapter is entitled to care",
		"subject to 40 CFR part 52 and 77 CFR part 1400", // the second number is a title
		"will be governed by 40 CFR part 60 and 77 U.S.C. 3711",
		"disclosed under § 52.21(b) (or § 52.99T(b), as applicable) of the plan",
		"§ 52.21 (or §§ 52.98A and 52.99A, as appropriate) do not apply",
		"a subsidiary for which an election under § 52.99(i)(2) is made",
		"The Commission may waive compliance with any provision of this § 52.99.",
		"in accordance with § 52.21, which implements 40 CFR 52.99.",
		"The definitions of Issue and State, and §§ 52.98 and 52.99, are effective January 1, 1997.",
		"See paragraph (b) of this section as contained in 40 CFR part 1 revised as of April 1, 2005. The rule in § 52.99 applies.",
		"standards in § 52.99(d)(3) or § 52.21(d)(3)", // the other choice still works
		"§ 52.99, as in effect on January 1, 1990, governs",
		"40 CFR 52.99 (1994)",
		"contained in 40 CFR part 77, revised as of July 1, 1995",
		"section 99.5 of the Act",
		"§ 52.99 of the State code",
		"§ 52.99 was removed on May 1, 1999",
		"under 26 CFR 1.401(a)(9)-4(f)(1) and 26 CFR 31.3121(a)(5)-1T(b)",
		"under 43 CFR 3175.30", // numbered by subpart inside part 3170
		"§§ 52.21-52.21 apply",
		"The provisions of §§ 52.21 through 52.99 apply", // the range still leads to live text
		"The provisions of §§ 52.10 through 52.21 apply",
		"parts 60 through 77 of this chapter apply",
		"(1) CEA-542-B, Cable Channel Plan, July 2003; IBR approved for § 52.99.",
		"For approval by OMB under the Paperwork Reduction Act of the collections in § 52.99, see § 52.21.",
		"The GSA standards are at 40 CFR 52.99, as added at 70 FR 67786.",
		"§ 52.99 Interlocutory review.",
		"Example. (i) X has income described in § 52.99(b).",
		"Illustration. The following example shows computations under this § 52.99.",
		"See 40 CFR part 77 as then in effect.",
		"See § 52.99 contained in 40 CFR part 1, revised April 1, 2001.",
		"This part supplements the rules that were published by the Council in 40 CFR part 77 and took effect earlier.",
		"(1) OMB 1625-0040—40 CFR 52.21, 52.97, 52.98, 52.99.",
		"45 CFR part 81—Practice and procedure for hearings under part 77 of this title",
		"Application of § 52.99 to certain transactions. A group may apply § 52.99 (as contained in the CFR edition revised as of April 1, 1990) to its members.",
		"For engines at or below 100 kW, maximum engine power has the meaning given in § 52.99 of this chapter for 2010 and earlier model years.",
		"For transactions before July 8, 2004, see § 52.99 of this chapter (2003-1 C.B. 564. See § 52.21(b).), as it appeared in the April 1, 2003, edition of 40 CFR part 52.",
		"measures consistent with § 52.99 or any successor regulation",
		"review documentation in accordance with 40 CFR part 77, “Environmental Policies and Procedures,” or successor regulation",
		"Neither the statute governing records nor § 52.99 of this chapter apply to an informal hearing.",
		"A taxpayer may apply § 52.99 as contained in TD 9564 to such years. In applying § 52.99(d)(3), use the edition revised April 1, 2013.",
		"Regulations appear at 40 CFR parts 60-77.",
		"The requirements in 40 CFR part 77 are superseded by those in 2 CFR part 200.",
		"The regulations not issued under section 161b are §§ 52.21, 52.90, 52.91, 52.92, 52.93, 52.94, 52.95, 52.96, 52.97, 52.98.",
		"§ 52.99 Certain items. [Reserved]",
		"The rules in §§ 52.99, et seq., apply.",
		"The definitions apply in parts 52, 60, 61, 62 and 77 of this chapter.",
		"Exceptions under § 60.7 of this part must be filed.", // the text belongs to another part that it reprints
		"10 CFR 20.5", // title 10 is not in the index at all
	])("%s", (text) => expect(dead(text)).toEqual([]));

	test("a number one digit away from a live section of the same part is a slip, not a dead end", () => {
		expect(findDeadReferences("those identified under § 53.21(g)(7)", { title: 40, part: "52" }, index)).toEqual([]);
		expect(dead("those identified under § 53.29(g)(7)")).toEqual(["40 CFR 53.29"]);
	});

	test("environmental-review rules cited by bare number belong to title 40", () => {
		expect(dead("These are termed exclusions in the NEPA regulations; see § 1508.4.", 26, "1")).toEqual([]);
	});

	test("an appendix may reprint a part that is gone, with its own section numbers", () => {
		expect(findDeadReferences("except as provided in §§ 77.4 and 77.5, the record is private", { title: 40, part: "52", type: "APPENDIX" }, index)).toEqual([]);
		expect(findDeadReferences("as provided in 40 CFR 77.4", { title: 40, part: "52", type: "APPENDIX" }, index)).toHaveLength(1);
	});

	test("a range that is wholly gone is one finding, named as a range", () => {
		expect(findDeadReferences("The provisions of §§ 52.90 through 52.99 apply", { title: 40, part: "52" }, index)[0]).toMatchObject({ text: "52.90 through 52.99", range: true });
	});

	test("an appendix that reprints its own part is not followed into it", () => {
		expect(findDeadReferences("The floor described in § 52.99.", { title: 40, part: "52", type: "APPENDIX" }, index)).toEqual([]);
		expect(findDeadReferences("The floor described in § 60.7.", { title: 40, part: "52", type: "APPENDIX" }, index)).toHaveLength(1);
	});
});
