// ABOUTME: Tests for the sealed held-out agency rule.
// ABOUTME: Guards that the split is stable, whole-agency, and sized 25–45% of sections.
import { expect, test } from "vitest";
import { chooseRound, isHeldOut, isSealed } from "../src/holdout.ts";

const agencies = new Map(Array.from({ length: 80 }, (_, i) => [`agency-${i}`, 10 + (i % 7) * 30] as const));

test("the same agency always lands on the same side", () => {
	expect(isHeldOut("agency-3", 1)).toBe(isHeldOut("agency-3", 1));
	// Pinned: changing the hash rule after seeing data would break this.
	expect(Array.from({ length: 12 }, (_, i) => isHeldOut(`agency-${i}`, 1))).toMatchInlineSnapshot(`
		[
		  true,
		  true,
		  false,
		  false,
		  true,
		  true,
		  false,
		  false,
		  false,
		  false,
		  false,
		  false,
		]
	`);
});

test("the chosen round holds out between 25% and 45% of sections", () => {
	const round = chooseRound(agencies);
	let held = 0;
	let total = 0;
	for (const [slug, n] of agencies) {
		total += n;
		if (isHeldOut(slug, round)) held += n;
	}
	expect(held / total).toBeGreaterThanOrEqual(0.25);
	expect(held / total).toBeLessThanOrEqual(0.45);
});

test("one agency holding everything cannot be split and is reported", () => {
	expect(() => chooseRound(new Map([["only", 5]]))).toThrow(/no salt round/);
});

test("an agency opened after a check is no longer sealed, and the others still are", () => {
	const split = { round: 1, opened: ["agency-0"] };
	expect(isSealed("agency-0", split)).toBe(false);
	expect(isSealed("agency-1", split)).toBe(true);
	expect(isSealed("agency-2", split)).toBe(false);
	expect(isSealed("agency-0", { round: 1 })).toBe(true);
});
