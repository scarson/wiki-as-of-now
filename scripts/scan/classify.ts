// ABOUTME: Applies the expired-claim rules to extracted candidate sentences (JSON lines on stdin → claims on stdout).
// ABOUTME: Keeps rule ids and context with each claim so samples can be drawn per rule.
import { createInterface } from "node:readline";
import { once } from "node:events";
import { classifyArticle, type CandidateArticle } from "../../src/scan/classify-article";

const today = process.argv[2] ?? "2026-12-28";
const counts: Record<string, number> = {};
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let a: CandidateArticle;
  try { a = JSON.parse(line) as CandidateArticle; } catch { counts.unreadable = (counts.unreadable ?? 0) + 1; continue; }
  for (const claim of classifyArticle(a, today)) {
    const key = `${claim.kind}/${claim.rule}`;
    counts[key] = (counts[key] ?? 0) + 1;
    if (!process.stdout.write(JSON.stringify(claim) + "\n")) await once(process.stdout, "drain");
  }
}
process.stderr.write(JSON.stringify(counts, null, 1) + "\n");
