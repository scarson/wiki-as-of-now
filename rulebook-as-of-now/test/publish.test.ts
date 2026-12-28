// ABOUTME: Tests for the records shown on the public page.
// ABOUTME: Guards that unproven references are withheld and that quotes stay exact source text.
import { expect, test } from "vitest";
import type { LocatedFinding } from "../src/scan.ts";
import { excerpt, registerCitations, toPublicRecord } from "../src/publish.ts";

const f = (over: Partial<LocatedFinding>): LocatedFinding & { agency: string } => ({
	kind: "reference", title: 43, chapter: "II", part: "3190", section: "3192.9", type: "SECTION", heading: "§ 3192.9 X.", label: "(g)(3)", passage: 4,
	date: "", trigger: "3192.11", target: "43 CFR 3192.11", targetState: "missing", quote: "as provided in § 3192.11; and",
	why: "The passage points to 43 CFR 3192.11, which is not in the current CFR.", context: [], history: "[62 FR 49586, Sept. 22, 1997, as amended at 85 FR 1, Jan. 2, 2020]", agency: "BLM", ...over,
});

test("a reference nobody can show ever existed is withheld", () => {
	expect(toPublicRecord(f({}), new Map())).toBeNull();
	expect(toPublicRecord(f({}), new Map([["43 CFR 3192.11", { existed: false, lastSeen: null, goneSince: null, name: "" }]]))).toBeNull();
});

test("a proven reference carries both proofs and the date it disappeared", () => {
	const r = toPublicRecord(f({}), new Map([["43 CFR 3192.11", { existed: true, lastSeen: "2017-01-01", goneSince: "2020-02-01", name: "" }]]))!;
	expect(r).toMatchObject({
		cite: "43 CFR 3192.9(g)(3)", date: "2020-02-01", was: "https://www.ecfr.gov/on/2020-01-31/title-43/section-3192.11",
		gone: "https://www.ecfr.gov/on/2020-02-01/title-43/part-3192", link: "https://www.ecfr.gov/current/title-43/section-3192.9#p-3192.9(g)(3)",
		history: ["85 FR 1", "62 FR 49586"],
	});
	expect(r.why).toContain("The official record shows it there until 2020-02-01.");
});

test("long passages are cut at spaces around the trigger and keep it", () => {
	const text = `${"alpha ".repeat(200)}§ 3192.11 ${"omega ".repeat(200)}`;
	const e = excerpt(text, "3192.11");
	expect(e).toMatch(/^… alpha .*3192\.11 .*omega …$/);
	expect(e.length).toBeLessThan(730);
	expect(text).toContain(e.replace(/^… | …$/g, ""));
});

test("history citations are unique and newest first", () => {
	expect(registerCitations("[1 FR 2, Jan. 1, 1936, as amended at 3 FR 4; 3 FR 4]")).toEqual(["3 FR 4", "1 FR 2"]);
});

test("an ended agency carries the document that ended it", () => {
	const r = toPublicRecord(f({ kind: "ended", target: "Interstate Commerce Commission", date: "1996-01-01", proofTitle: "Public Law 104-88, section 101", proofUrl: "https://www.govinfo.gov/link/plaw/104/public/88" }), new Map())!;
	expect(r).toMatchObject({ kind: "ended", date: "1996-01-01", proofTitle: "Public Law 104-88, section 101", proofUrl: "https://www.govinfo.gov/link/plaw/104/public/88" });
});
