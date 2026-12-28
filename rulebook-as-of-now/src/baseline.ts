// ABOUTME: Runs the unchanged WikiAsOfNow detector over CFR sections so the two can be compared fairly.
// ABOUTME: Each CFR section is presented as an article section; only the reader differs from the original.
import { detectStaleClaims } from "../baseline/detector/detect";
import type { Passage } from "./parse.ts";
import { splitSentences } from "./sentences.ts";

export interface BaselineFinding { passage: number; sentence: string; year: number; explanation: string }

export function baselineFindings(section: { section: string; heading: string; passages: Passage[] }, asOf: string): BaselineFinding[] {
	const sentences: { text: string }[] = [];
	const owner: number[] = [];
	for (const p of section.passages) for (const s of splitSentences(p.text)) { sentences.push({ text: s.text }); owner.push(p.index); }
	const article = { title: section.section, revisionId: 0, sections: [{ heading: section.heading, level: 0, sentences }] };
	return detectStaleClaims(article, Number(asOf.slice(0, 4))).map((c) => ({
		passage: owner[c.sentenceIndex], sentence: c.sentenceText, year: c.year, explanation: c.explanation,
	}));
}
