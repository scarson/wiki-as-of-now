// ABOUTME: Tests for turning official version history and annual editions into proof that a cited section is gone.
// ABOUTME: Shapes copy real answers from the eCFR version service and the govinfo link service.
import { expect, test } from "vitest";
import { fromVersions, proofLinks } from "../src/evidence.ts";

const v = (date: string, name: string, removed = false) => ({ date, name, removed });

test("a removal in the version history dates the disappearance", () => {
	expect(fromVersions([v("2016-12-19", "§ 3000.12 Fees."), v("2026-04-01", "§ 3000.12 Fees.", true)])).toEqual({ existed: true, lastSeen: "2016-12-19", goneSince: "2026-04-01", name: "§ 3000.12 Fees." });
});

test("a section emptied to [Reserved] counts as gone from that date", () => {
	expect(fromVersions([v("2017-01-01", "§ 1.2 Fees."), v("2019-01-01", "§ 1.2 [Reserved]")])).toMatchObject({ existed: true, goneSince: "2019-01-01", name: "§ 1.2 Fees." });
});

test("a number that was only ever reserved never existed as a rule", () => {
	expect(fromVersions([v("2017-01-01", "§ 1.2 [Reserved]")])).toMatchObject({ existed: false });
	expect(fromVersions([])).toMatchObject({ existed: false });
});

test("a section removed and later put back is judged on its latest state", () => {
	expect(fromVersions([v("2017-01-01", "§ 1.2 A."), v("2018-01-01", "§ 1.2 A.", true), v("2019-01-01", "§ 1.2 B.")])).toMatchObject({ existed: true, goneSince: null });
});

test("proof links point at the official copy from the day before removal, or the last annual edition found", () => {
	expect(proofLinks({ title: 43, part: "3000", section: "3000.12" }, { existed: true, goneSince: "2026-04-01", lastSeen: "2016-12-19", name: "" }))
		.toEqual({ was: "https://www.ecfr.gov/on/2026-03-31/title-43/section-3000.12", gone: "https://www.ecfr.gov/on/2026-04-01/title-43/part-3000" });
	expect(proofLinks({ title: 29, part: "1613", section: null }, { existed: true, goneSince: null, lastSeen: "2003", name: "", edition: "https://www.govinfo.gov/x.pdf" }).was).toBe("https://www.govinfo.gov/x.pdf");
});
