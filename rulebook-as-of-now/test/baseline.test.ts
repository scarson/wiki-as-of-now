// ABOUTME: Checks that the comparison detector is the untouched WikiAsOfNow one, and runs on CFR sections.
// ABOUTME: Hashes are pinned so nobody can quietly weaken the thing being compared against.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { baselineFindings } from "../src/baseline.ts";

test("the vendored detector files are unchanged", () => {
	const dir = new URL("../baseline/detector/", import.meta.url);
	const hashes = Object.fromEntries(readdirSync(dir).sort().map((f) =>
		[f, createHash("sha256").update(readFileSync(new URL(f, dir))).digest("hex").slice(0, 16)]));
	expect(hashes).toMatchInlineSnapshot(`
		{
		  "detect.ts": "106fd46a07ee706b",
		  "governs.ts": "d11d42a8e504adef",
		  "markers.ts": "06ae3255c630a18a",
		  "score.ts": "8ddc7a37c7a2fe5a",
		  "suppress.ts": "c3024fc5f547b9d1",
		}
	`);
});

test("it flags a past expectation and is given only a year, as in the original", () => {
	const passages = [{ label: "(a)", text: "The bridge is expected to open in 2015.", context: [], example: false, index: 0 }];
	expect(baselineFindings({ section: "1.1", heading: "§ 1.1 X.", passages }, "2026-12-28")).toMatchObject([{ passage: 0, year: 2015 }]);
});
