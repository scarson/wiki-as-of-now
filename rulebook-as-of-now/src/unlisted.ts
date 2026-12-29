// ABOUTME: Chooses which paragraphs the fixed rules did not list are worth sending to a reader.
// ABOUTME: Deterministic: every date named has passed, and a word of time stands shortly before one of them.
import { findDates } from "./dates.ts";

const TIME_WORD = /\b(?:until|through|before|prior to|by|no later than|not later than|on or before|during|for|in|between|expires?|ends?|ending|within)\b/i;
const LONGEST = 1500;

export function worthReading(text: string, asOf: string): boolean {
	if (text.length > LONGEST || !/\b(?:19|20)\d\d\b/.test(text)) return false;
	const dates = findDates(text);
	return dates.length > 0 && dates.every((d) => d.end < asOf) && dates.some((d) => TIME_WORD.test(text.slice(Math.max(0, d.startOffset - 40), d.startOffset)));
}
