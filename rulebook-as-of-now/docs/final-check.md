<!-- ABOUTME: The final check, written down before any held-out agency's finding was read. -->
<!-- ABOUTME: Run once, after the detector is frozen; results are reported here whatever they show. -->

# The final check

Written 2026-12-28, before the detector was frozen and before anyone building it had read a single finding from a held-out agency. The check runs once. If it fails, the result stands and is reported; a later version needs a fresh sealed set.

## What is sealed

- **Agencies.** 59 of 147 agencies, chosen by a hash of their name (`src/holdout.ts`), holding 42% of all sections. They include Environmental Protection, Agriculture, Transportation, Housing, Defense, Commerce and Education. The scan counts their findings but never shows them.
- **Years.** Building used the copy of 2017-01-03 and removals up to 2021-01-04. The final check uses the copy of 2021-01-04 and removals after it.

## What was frozen

Frozen on 2026-12-29 at commit `58408c0`, before any sealed finding was drawn or read. The detector, the reference check, the ended-program table and the split are all as they stand in that commit. The last practice rounds on fresh passages from the visible agencies were 286 of 300 and 292 of 300; the practice catch rate was 20 of 42 removals whose words show they had run out.

## Question 1: is what we list truly expired?

300 passages are drawn at random from everything publishable in the held-out agencies in the latest copy. Reviewers who have not seen the code judge each against [the rubric for "truly expired"](rubric.md). `unsure` counts as wrong. A second reviewer judges the same 300 independently; both figures and their agreement are reported. **Target: 95%.**

## Question 2: does the list catch what agencies later removed as obsolete?

1. Take every final rule published after 2021-01-04 that the Federal Register search returns for a fixed set of words (`scripts/fetch-rules.ts`: obsolete, expired, outdated, no longer applicable and similar).
2. Read which sections or paragraphs the agency's own sentences say it removes for that reason (`src/removals.ts`).
3. Keep a removal only if the text stood in the 2021-01-04 copy and has no near-match (60% shared words) in the same part of the latest copy.
4. Reviewers who cannot see our list answer two questions about each: did the agency remove this text because it had run out? Does the removed text itself show that, through a date, period, named program or reference that was already over?

Reported, for our list and for the unchanged WikiAsOfNow detector:

| Figure | Removals counted |
|---|---|
| Catch rate, all | every removal the agency called obsolete |
| Catch rate, visible in the text | those whose own words show a date, period, program or reference that had ended |

The list is made from the 2021-01-04 copy as of that day. A second figure asks the same of the same text as of the day before the agency's rule came out, since a live list is refreshed. **Target: more than half.**

## What this cannot show

- The reviewers are AI models, not lawyers. An expert's reading of the same 300 passages would settle it; the page has buttons for exactly that.
- Some removals name no section in their explanation and are missed by step 2, for both detectors alike.
- Agencies clean up unevenly, so the removed text is not a random sample of all expired text.
