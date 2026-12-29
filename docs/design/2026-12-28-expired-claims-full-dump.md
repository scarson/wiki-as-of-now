<!-- ABOUTME: How the whole English Wikipedia is read for expired claims: rules, sources, tests, results and the reasoning behind them. -->
<!-- ABOUTME: Holds the measured numbers, the dead ends and the open questions, so the next revision need not rediscover them. -->

# Expired claims across the whole of English Wikipedia

**Status:** rules frozen at commit `1a823c7` for the sealed check. Source finding is still short of its target.
**Contract:** [Wikipedia generative-AI compliance contract](../policy/wikipedia-genai-compliance.md). Detection uses no model, nothing here writes article text, and nothing edits Wikipedia.

## What it does

1. `scripts/scan/extract.ts` streams a public dump, reads each article to sentences (`src/scan/`), and keeps a wide net of candidate sentences with their neighbours. Re-running rules on the net takes about a minute; re-reading the dump takes about half an hour on four cores.
2. `scripts/scan/classify.ts` applies the fixed rules in `src/detector/expired.ts`.
3. `scripts/scan/build-list.ts` ranks articles by monthly readers and writes the browsable list.
4. `scripts/sources/` finds and checks sources (below).

Each sentence lands in one of four groups:

| Group | Meaning | On the main list |
|---|---|---|
| `overdue_plan` | Still written as future, although the date has passed | yes |
| `dated_statement` | A changing value given for an old date | yes |
| `past_plan` | A past-tense plan with no outcome, or a story told in the future tense | no |
| `dated_status` | An old statement that may still hold | no |

Biographies of living people and disputed articles sit in a separate human-only view and never carry a prepared source.

## Results

| Measure | Result | Target | How |
|---|---|---|---|
| Listed sentences truly out of date | **92.9%** (91.3–94.5) | 90% | 1,000 random main-list sentences, drawn after the freeze, labelled by five separate agents. A second reader agreed on 197 of 200. |
| Same measure, first detector (`src/detector/detect.ts`) | 27.5% (21–34) | – | 200 random sentences it flags in the same net |
| Expired sentences caught | about 17% (rough range 9–28%); about 40% of those with a clear time word | – | 1,200 random unlisted sentences, scaled by stratum |
| Random claims with a settling source | **33%** (22–43); 39% counting sources for the main figure only | 70% | fresh trial on 80 random claims. A second reader checked 19 of the first reader's 28 matches and moved 2 to partly answered; the other 9 came from hinting queries and are not on the page. An earlier trial of 60, used while building, gave 30%. |
| Most-read claims with a settling source | 457 of 1,400 (33%) | – | same method: 155 of the first 400, 302 of the next 1,000, each confirmed by a second reader |
| Official-file matches that name the right place | 146 of 150, 1 wrong, 3 unclear | – | read by a separate agent |
| Sealed check of 500 random claims | not run | 70% | saved until a trial comes near the target, because a sealed set can be used once |
| Minutes per fix | not measured | 5 | needs real editors |

The labels come from agents, not from Wikipedia editors. Readers of the same kind can share a blind spot, so agreement between them is weaker evidence than agreement with an editor.

**Later edits did not confirm the rules.** The rules were run on part of the June 2023 copy. By December 2026, 37% of 1,702 flagged sentences had changed, against 41% of similar unflagged ones. Most expired sentences are never touched, and busy articles change for every reason, so this test cannot tell the groups apart.

## Sources

A source counts only when its words are found again on the page it is said to come from.

- **Official data files** (`src/sources/official-figures.ts`). Statistics files of 15 countries answer about 29,000 claims in ten seconds with no AI: the United States, Switzerland, Spain, Serbia, Sweden, Italy, Mexico, Panama, Estonia, Hungary, Tanzania, Croatia, Japan, Bulgaria and Germany. A place must match by name and by the larger area its article names. Where the file holds the claim's old value, that must match too; elsewhere a size more than twice or less than half the old one is taken for a namesake. The addresses are in `scripts/sources/official-figures.ts`. Some files were first converted to CSV by hand-run scripts that are not in the repository.
- **Settled or partly settled.** A census sentence often dates people, households and families together. A headcount answers only the first, so such a match is marked `part`. Of the listed sentences, 18,609 are settled and 11,081 partly.
- **Web pages.** Agents search with neutral queries and name pages to read. `live-pages.ts` opens them, `passages.ts` picks a few word-for-word passages and table rows, a reading agent points at one, and `check-quotes.ts` confirms it. A quoted table row must be a run of whole neighbouring cells of one row. For the last 1,000 claims, a newer figure also had to carry a date from 2010 or later in its quote, title or address, or a publication date; ten that did not are shown as related. Searching and reading cost about 9,400 tokens a claim, or 31,000 for each one settled.
- **Two readers for "settled".** A second agent, shown only the sentence and the quotes, checked all 504 web matches still marked settled after the date check. It kept 451 (89%), called 37 partly answered, 7 wrong and 9 unclear. Those 53 were marked down. The usual faults were undated pages, text written before the event, and film databases whose "released" label may be filled in ahead of time. This costs about 1,500 tokens a claim.
- **Refusals are respected.** The reader obeys robots.txt under its own name and under the names of Anthropic's readers, because its passages go to an AI reader. This costs coverage: one statistics site that turns such readers away would by itself have settled 10 more of the 60 trial claims.

## Reasoning and dead ends

- **Wide net first, rules second.** The first version read the dump with the rules built in, and every rule change cost a full re-read. Keeping a net separate made blind rounds affordable. The net itself then proved too narrow (bracketed figures, undated plans in articles about one event), so the dump was read a second time.
- **Agents score, they do not teach.** Until the owner decides otherwise, labels reach the rule-writers only as totals per rule and per coded feature. Rules came from reading other random samples. Rounds went 78%, 85%, 85%, 85%, 88%, 92.8%, 90.2% after widening, and 92.9% sealed.
- **Newest official figure.** An old census is not out of date where no later census exists. `LAST_CENSUS` lists such countries from general knowledge; it needs a check whenever a country publishes a new census.
- **Competition rules read like plans.** "Players who lose shall not be credited" is a standing rule. Plans taken from an article's title therefore skip rules sections and conditional sentences.
- **Completeness and precision pull apart.** What the list misses is mostly plain present-tense text with an old year and no time word. Adding it by rule would bring in far more correct history than expired claims.
- **Considered and left:** citations in other Wikipedia articles as a bulk source. The harvest works, but it mostly returned pages that repeat the claim.
- **Queries that hint at the answer.** Search agents sometimes put a guessed outcome in a query. They report it, and the sources of those claims are left off the list. In the fresh trial 9 of the 28 settled claims had at least one such query, so the neutral-only rate is lower than 33%.
- **Tried and left:** Poland (the statistics service limits requests, and most claims there are recent), and Canada (the census site refuses AI readers).

## What is still uncertain

- Whether 70% is reachable for random claims. About one listed sentence in ten is a Russian village headcount, and the official per-village 2021 census files cannot be reached from the build machine. Indian towns (about 3,800 claims) are in the same position. With both, the rate might reach the mid-40s; the rest needs a search for each claim, which settled about a third in the fresh trial.
- Whether a newer estimate settles an old census count for editors, or only a newer census does. Here a newer official value counts.
- How far the agents' idea of "out of date" matches an editor's.

## Open decisions for the owner

1. May agents' labels be shown to the rule-writers?
2. Do past-tense plans with no outcome count as out of date?
3. Should these rules replace the detector on the live site? Until then `detect.ts` is unchanged.
4. Can the owner download the Russian, Indian and Lithuanian census files, whose sites do not answer from here?
