// ABOUTME: Tests which unlisted paragraphs are worth sending to a reader.
// ABOUTME: A paragraph qualifies when every date it names has passed and a time word stands before one of them.
import { expect, test } from "vitest";
import { worthReading } from "../src/unlisted.ts";

const ASOF = "2026-12-28";

test.each([
	["Pollock harvested with trawl gear (applicable through December 31, 2002).", true],
	["The plan shall be implemented by April 1, 1981, except as provided in appendix E.", true],
	["The operator must keep records until December 31, 2030.", false],
	["Reports due by May 1, 1999, and again by May 1, 2031.", false],
	["The Act of August 1, 1956 governs this part.", false],
	["Records must be kept for three years.", false],
])("%s", (text, expected) => expect(worthReading(text, ASOF)).toBe(expected));

test("leaves out paragraphs too long to judge in one reading", () => {
	expect(worthReading(`The plan shall be filed by April 1, 1981. ${"More text. ".repeat(200)}`, ASOF)).toBe(false);
});
