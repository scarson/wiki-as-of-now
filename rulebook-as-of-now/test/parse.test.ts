// ABOUTME: Tests for reading eCFR XML into located passages.
// ABOUTME: Fixtures are made-up rules in the official eCFR markup shape; they only exercise the reader.
import { expect, test } from "vitest";
import { parseTitle, type Passage } from "../src/parse.ts";

const wrap = (inner: string) => `<?xml version="1.0"?><ECFR><DIV1 N="7" TYPE="TITLE"><HEAD>Title 7—Agriculture</HEAD>
<DIV3 N="XIV" TYPE="CHAPTER"><HEAD>CHAPTER XIV—EXAMPLE CORPORATION</HEAD>
<DIV5 N="1412" TYPE="PART"><HEAD>PART 1412—EXAMPLE PAYMENTS</HEAD>
<AUTH><HED>Authority:</HED><PSPACE>7 U.S.C. 1.</PSPACE></AUTH><SOURCE><HED>Source:</HED><PSPACE>67 FR 100, Jan. 2, 2002, unless otherwise noted.</PSPACE></SOURCE>
<DIV6 N="A" TYPE="SUBPART"><HEAD>Subpart A—General</HEAD>${inner}</DIV6></DIV5></DIV3></DIV1></ECFR>`;

const parse = (inner: string): Passage[] => [...parseTitle(wrap(inner)).sections].flatMap((s) => s.passages);

test("a section carries its full location, heading and history note", () => {
	const { sections } = parseTitle(wrap(
		`<DIV8 N="§ 1412.5" TYPE="SECTION"><HEAD>§ 1412.5   Sign-up &amp; dates.</HEAD><P>Plain text.</P><CITA TYPE="N">[67 FR 100, Jan. 2, 2002, as amended at 70 FR 5, Jan. 3, 2005]</CITA></DIV8>`));
	expect(sections).toHaveLength(1);
	expect(sections[0]).toMatchObject({
		title: 7, chapter: "XIV", part: "1412", subpart: "A", section: "1412.5", type: "SECTION",
		heading: "§ 1412.5 Sign-up & dates.", history: "[67 FR 100, Jan. 2, 2002, as amended at 70 FR 5, Jan. 3, 2005]",
		partSource: "67 FR 100, Jan. 2, 2002, unless otherwise noted.",
	});
	expect(sections[0].passages.map((p) => p.text)).toEqual(["Plain text."]);
});

test("paragraph labels nest, and lead-ins travel with their children", () => {
	const ps = parse(`<DIV8 N="§ 1412.6" TYPE="SECTION"><HEAD>§ 1412.6   X.</HEAD>
<P>(a) <I>General.</I> You must file:</P><P>(1) A form; and</P><P>(i) Its copy.</P><P>(ii) Its seal.</P><P>(2) A map.</P><P>(b)(1) Second.</P><P>(A) odd</P></DIV8>`);
	expect(ps.map((p) => p.label)).toEqual(["(a)", "(a)(1)", "(a)(1)(i)", "(a)(1)(ii)", "(a)(2)", "(b)(1)", "(b)(1)(A)"]);
	expect(ps[2].context).toEqual(["(a) General. You must file:", "(1) A form; and"]);
	expect(ps[5].context).toEqual([]);
});

test("the letter i after h is a letter, not a numeral", () => {
	const ps = parse(`<DIV8 N="§ 1412.7" TYPE="SECTION"><HEAD>§ 1412.7   X.</HEAD><P>(h) One.</P><P>(i) Two.</P><P>(1) Three.</P><P>(j) Four.</P></DIV8>`);
	expect(ps.map((p) => p.label)).toEqual(["(h)", "(i)", "(i)(1)", "(j)"]);
});

test("tables, history notes and editorial notes are not passages", () => {
	const ps = parse(`<DIV8 N="§ 1412.8" TYPE="SECTION"><HEAD>§ 1412.8   X.</HEAD><P>Body.</P><TABLE><TR><TD><P>cell 2001</P></TD></TR></TABLE>
<EDNOTE><HED>Editorial Note:</HED><PSPACE>note</PSPACE></EDNOTE><EFFDNOT><HED>Effective Date Note:</HED><PSPACE>At 1 FR 1, expires.</PSPACE></EFFDNOT></DIV8>`);
	expect(ps.map((p) => p.text)).toEqual(["Body."]);
});

test("the effective-date note is kept on the section as evidence", () => {
	const { sections } = parseTitle(wrap(`<DIV8 N="§ 1412.8" TYPE="SECTION"><HEAD>§ 1412.8   X.</HEAD><P>Body.</P><EFFDNOT><HED>Effective Date Note:</HED><PSPACE>At 1 FR 1, expires.</PSPACE></EFFDNOT></DIV8>`));
	expect(sections[0].notes).toEqual(["Effective Date Note: At 1 FR 1, expires."]);
});

test("a reserved section is known but has no passages", () => {
	const { sections } = parseTitle(wrap(`<DIV8 N="§ 1412.9" TYPE="SECTION"><HEAD>§ 1412.9   [Reserved]</HEAD></DIV8>`));
	expect(sections[0].reserved).toBe(true);
	expect(sections[0].passages).toEqual([]);
});

test("parts and appendices are listed", () => {
	const r = parseTitle(wrap(`<DIV9 N="Appendix A to Part 1412" TYPE="APPENDIX"><HEAD>Appendix A to Part 1412—Forms</HEAD><P>1. Do this.</P></DIV9>`));
	expect(r.parts.map((p) => p.part)).toEqual(["1412"]);
	expect(r.sections[0]).toMatchObject({ type: "APPENDIX", section: "Appendix A to Part 1412" });
});

test("a department-wide subtitle stands in for the chapter", () => {
	const xml = `<ECFR><DIV1 N="7" TYPE="TITLE"><HEAD>T</HEAD><DIV2 N="A" TYPE="SUBTITLE"><HEAD>S</HEAD><DIV5 N="1" TYPE="PART"><HEAD>PART 1</HEAD>
<DIV8 N="1.1" TYPE="SECTION"><HEAD>§ 1.1 X.</HEAD><P>Y.</P></DIV8></DIV5></DIV2><DIV2 N="B" TYPE="SUBTITLE"><DIV3 N="I" TYPE="CHAPTER"><DIV5 N="27" TYPE="PART"><HEAD>PART 27</HEAD>
<DIV8 N="27.1" TYPE="SECTION"><HEAD>§ 27.1 X.</HEAD><P>Y.</P></DIV8></DIV5></DIV3></DIV2></DIV1></ECFR>`;
	expect(parseTitle(xml).sections.map((s) => s.chapter)).toEqual(["Subtitle A", "I"]);
});

test("worked examples are marked, and marking stops when the rule text resumes", () => {
	const ps = parse(`<DIV8 N="§ 1412.10" TYPE="SECTION"><HEAD>§ 1412.10 X.</HEAD><P>(a) Rule.</P>
<EXAMPLE><HED>Example 1. Sale.</HED><PSPACE>A sells in 2001.</PSPACE><P>(ii) More facts.</P></EXAMPLE><P>(b) <I>Example.</I> B buys in 2002.</P><P>(1) Then B sells.</P><P>B is happy.</P><P>(c) Rule again.</P>
<P><I>Example 3.</I> C buys.</P><P>(i) <I>Facts.</I> C sells.</P><P>(d) Rule.</P></DIV8>`);
	expect(ps.map((p) => [p.label, p.example])).toEqual([
		["(a)", false], ["", true], ["", true], ["(b)", true], ["(b)(1)", true], ["", true], ["(c)", false], ["", true], ["(c)(i)", true], ["(d)", false],
	]);
	expect(ps[1].text).toBe("Example 1. Sale. A sells in 2001.");
});
