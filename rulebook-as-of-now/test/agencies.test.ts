// ABOUTME: Tests for assigning every CFR chapter to one top-level agency.
// ABOUTME: The assignment decides which side of the sealed split a section falls on, so sub-agencies must follow their parent.
import { expect, test } from "vitest";
import { agencyLookup } from "../src/agencies.ts";

const lookup = agencyLookup([
	{ slug: "agriculture-department", name: "Department of Agriculture", cfr_references: [{ title: 2, chapter: "IV" }], children: [
		{ slug: "farm-service-agency", name: "Farm Service Agency", cfr_references: [{ title: 7, chapter: "VII" }] } ] },
	{ slug: "epa", name: "Environmental Protection Agency", cfr_references: [{ title: 40, chapter: "I" }], children: [] },
]);

test("a sub-agency's chapter belongs to its parent for the split, and keeps its own name for display", () => {
	expect(lookup(7, "VII")).toEqual({ parent: "agriculture-department", name: "Farm Service Agency" });
	expect(lookup(2, "IV")).toEqual({ parent: "agriculture-department", name: "Department of Agriculture" });
});

test("a chapter no agency claims gets its own group instead of silently joining another", () => {
	expect(lookup(12, "XV")).toEqual({ parent: "unlisted-12-XV", name: "Title 12, chapter XV" });
});
