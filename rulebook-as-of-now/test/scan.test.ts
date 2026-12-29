// ABOUTME: Tests for reading a whole section: what one paragraph says about a reference holds for the others.
// ABOUTME: Uses made-up section text; the full rulebook is scanned by scripts/scan.ts.
import { expect, test } from "vitest";
import { citesOldEdition } from "../src/scan.ts";

const section = (...texts: string[]) => ({ passages: texts.map((text, index) => ({ text, index, label: "", context: [], example: false })) });

test("a number cited once by its old edition means that edition throughout the section", () => {
	const s = section("A group may apply § 1.1502-20T (as contained in the CFR edition revised as of April 1, 1990).", "The certification with respect to § 1.1502-20T may not be withdrawn.");
	expect(citesOldEdition(s, "1.1502-20T")).toBe(true);
	expect(citesOldEdition(s, "1.1502-20T(g)(3)")).toBe(true);
	expect(citesOldEdition(s, "1.1502-2")).toBe(false);
	expect(citesOldEdition(section("The certification under § 1.1502-20T may not be withdrawn."), "1.1502-20T")).toBe(false);
});
