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

## Results of the first check (2026-12-29)

Neither target was met.

**Precision: 94.0%, target 95%.** Each of two independent reviewers judged 282 of 300 passages truly expired. They gave the same answer on 298. With 300 passages the true share is likely between 91% and 96%.

| Kind | Passages | Reviewer A | Reviewer B |
|---|---|---|---|
| Dead references | 188 | 184 | 183 |
| Passed dates | 107 | 96 | 97 |
| Ended agencies and programs | 5 | 2 | 2 |

Most mistakes had one shape: a deadline with a second, living half ("by October 1, 1984, or within 90 days of having imports").

**Catch rate: 29%, target more than half.** 183 named removals were found. Reviewers said 114 had been taken out because they had run out, and in 42 of those the words themselves showed it.

| Removals counted | Number | Our list | Unchanged WikiAsOfNow detector |
|---|---|---|---|
| All that had run out | 114 | 18 (16%) | 3 (3%) |
| Visible in the text | 42 | 12 (29%) | 2 (5%) |

The figure as of the day before each rule is the same. The practice figure had been 48% (20 of 42), so the held-back agencies do write differently, which is what holding them back was meant to show.

Every passage, removal and answer is in `data/final-check-1/`.

# The second check

Written 2026-12-29, before any change made in answer to the first check.

- **Opened.** Seven agencies whose passages the builder has now read in the results above: Environmental Protection, Agriculture, Transportation, Housing, Commerce, Education, Small Business. They become practice material.
- **Still sealed for precision.** The other 52 held-back agencies, led by Defense, General Services, FDIC, Federal Trade Commission and the Agency for International Development. The builder has read none of their findings. 300 passages (or all, if fewer), two reviewers, same rubric. **Target: 95%.**
- **Still sealed for the catch rate.** Removals after 2021-01-04 at every agency except the seven opened ones. No later removal at any of these has been read by the builder. For the agencies used in practice this tests later years only; the 52 test both. The two groups are reported apart. **Target: more than half of the removals visible in the text.**

**Frozen on 2026-12-29 at commit `20d807e`**, before any of this check's passages or removals was drawn or read. Last practice figures on passages from visible and opened agencies that had not been read before: 223 of 240, then 230 of 240 dated passages (95.8%), and 58 of 60 references. Practice catch rate: 28 of 42 visible removals at the opened agencies and 18 of 35 for 2017 to 2021. Both catch figures flatter the list, because it was improved on those same removals.

Passages drawn for the first check are left out of the new draw.

The first result stays on record whatever the second one shows.

## Results of the second check (2026-12-29)

The accuracy target was met. The catch-rate target was missed again.

**Precision: 97.7%, target 95%.** Each of two independent reviewers judged 293 of 300 passages truly expired, and they gave the same answer on all 300. That much agreement was checked for copying: their reasons are worded differently and neither opened the other's file. With 300 passages the true share is likely between 95% and 99%.

| Kind | Passages | Judged expired |
|---|---|---|
| Dead references | 216 | 212 |
| Passed dates | 68 | 66 |
| Ended agencies and programs | 16 | 15 |

The figure leans on dead references, which make up most of the list in these agencies.

**Catch rate: 21%, target more than half.** 287 named removals were found. One reviewer read each; 128 had been taken out because they had run out, and in 53 of those the words themselves showed it.

| Removals counted | Number | Our list | Unchanged WikiAsOfNow detector |
|---|---|---|---|
| All that had run out | 128 | 13 (10%) | 6 (5%) |
| Visible in the text | 53 | 11 (21%) | 3 (6%) |
| Visible, agencies used in practice, later years | 49 | 11 | 3 |
| Visible, agencies still sealed | 4 | 0 | 0 |

The figure as of the day before each rule is the same. Practice had shown 28 of 42, on removals the list had been improved on. Most of that gain did not carry over: it came from learning particular wordings, not the general pattern.

Every passage, removal and answer is in `data/final-check-2/`.

# The third check

Written 2026-12-29, before any change made in answer to the second check and before any rule published between October 2013 and the end of 2016 was downloaded or read.

**Why more years.** The builder has now read every later removal from 2017 on. The Government Publishing Office keeps yearly editions of the whole Code from before that, so earlier years can supply both new practice material and an unread test.

- **To learn from.** The 2000 edition compared with the 2010 edition, and removals named in rules from 2001 to 2009. Also everything already read. Removals at the 52 held-back agencies are left out here.
- **Sealed for the catch rate.** The 2013 edition compared with the 2017 edition (the 2017-01-03 copy lacks four large titles), and removals named in rules published from 2013-10-02 to 2016-12-31, at every agency. None of these rules, removals or listings will be read before the freeze. Same two questions to reviewers, same rubric. **Target: more than half of the removals visible in the text.**
- **Sealed for precision.** 300 passages from the 52 agencies held back until the second check. That check's reading showed the builder only the seven it got wrong; those and every passage drawn before are left out, and the builder looks at no other finding from these agencies. Two reviewers. **Target: 95%.**

One known limit: the detector knows how agencies wrote in 2017 and later, and much of that text also stood in 2013. The passages in the test, though, had all been removed by 2017.

**Frozen on 2026-12-29 at commit `662c8e5`**, before any rule, removal or listing in this check was read. Practice before the freeze: the 2001 to 2009 removals went from 16 to 22 of 54 visible (25 as of the day before each rule), partly by reading them. Listings added since the second check scored 140 of 160, then 65 of 71 after fixes, and the faults found were fixed again. They are a small part of the list.

**What we expect, written down in advance.** A miss on the catch rate. In a blind pilot, reviewers applying the rubric to the removals from both practice windows, mixed with 470 ordinary passages, flagged 43 of 107. Reviewers and list together reached 49 of 107 (46%), and only 16 of the 53 from after 2021. Much of what agencies remove as obsolete is a start date, a group fixed long ago, or a program whose end the text does not state. The rubric calls those live. So a strict list probably cannot reach half, whoever or whatever does the reading.

Both earlier results stay on record whatever this one shows.

## What the third check found

Run once, 2026-12-29, on the frozen code. Evidence: `data/final-check-3/`.

- **Precision: 177 of 178 (99.4%), both reviewers. Target met.** The plan said 300 passages, but only 178 unread ones were left at the 52 sealed agencies, so every one was judged. Cross-references 121 of 121, dates 52 of 52, ended programs 4 of 5. Both reviewers marked the same error: a protective-order rule for NAFTA panels, which the later agreement keeps alive for old cases (19 CFR 207.93(d)).
- **Catch rate: 16 of 67 visible removals (24%), 18 (27%) as of the day before each rule. Target missed.** The unchanged detector caught 5 (7%). By what the text shows: dates 14 of 47, programs 0 of 14, cross-references 2 of 6. Of all 132 removals the agency said had run out, 17 (13%) were listed.
- **Beside the earlier checks.** 12 of 42 (29%), 11 of 53 (21%), 16 of 67 (24%). Different years and mostly different agencies give the same answer: about a quarter.

# The fourth check

Written 2026-12-29, after the third check's misses were read and before any rule published between 2010-10-02 and 2013-10-01 was read.

The third check's misses included plain sentences the detector should have read, such as a list entry reading "Hops … until January 1, 2013" (7 CFR 205.606(l)). Those shapes were added. The fair test of that change is years nobody has read, and one such stretch is left: the 2010 edition compared with the 2013 edition, and removals named in rules published from 2010-10-02 to 2013-10-01, at every agency.

- Same two questions to reviewers, same rubric, run once. **Target: more than half of the removals visible in the text.** We again expect a miss, for the reasons given under the third check.
- No unread passages are left at the sealed agencies, so precision is not tested again. Newly added listings are reviewed as practice only.

**Frozen on 2026-12-29 at commit `f46dd1b`**, before any rule or removal in this check was read.

## What the fourth check found

Run once, 2026-12-29, on the frozen code. Evidence: `data/final-check-4/`.

- **Catch rate: 9 of 44 visible removals (20%), the same the day before each rule. Target missed.** The unchanged detector caught 3 (7%). Dates 9 of 37, programs 0 of 6, cross-references 0 of 1. Of all 111 removals the agency said had run out, 15 (14%) were listed.
- On the third check's removals, read by then, the same changes had moved the rate from 24% to 30%, and from 27% to 45% as of the day before each rule. None of that gain carried over to unread years.

| Check | Removals from | Caught | Unchanged detector |
|---|---|---|---|
| 1 | 2021 to 2026, the 59 held-back agencies | 12 of 42 (29%) | 2 |
| 2 | 2021 to 2026, mostly other agencies | 11 of 53 (21%) | 3 |
| 3 | 2013 to 2016, all agencies | 16 of 67 (24%) | 5 |
| 4 | 2010 to 2013, all agencies | 9 of 44 (20%) | 3 |

**Conclusion.** Precision is met. The catch rate is not, and more hand-written sentence shapes will not get it there: each batch fits the passages it was written from and hardly any others. No unread stretch of years is left, so a further claim of progress would need either new removals as agencies make them, or a different approach that Sam chooses.

# The reader trial

Written 2026-12-29, before any reader saw a passage. Sam agreed to a trial of AI readers for passages the fixed rules skip, to be shown under their own label. The rules themselves stay model-free.

- **What readers see.** Unlisted paragraphs in which every date has passed and a time word stands before one of them (`src/unlisted.ts`). There are 37,155 in the current Code. The estimate given to Sam, about 120 agents for a full read, was based on a narrower pool of 18,112.
- **Steps.** One reader marks sentences that have expired (`docs/misses-review.md`). A second, separate reader checks each mark (`docs/reviewer-instructions.md`). An entry counts only if both agree. Then two more reviewers judge every mark, accepted or not, without being told which is which.
- **Accuracy.** 1,000 paragraphs drawn at random from the current Code. **Pass mark: both final reviewers agree on at least 95% of accepted entries.** Because all of these are the same kind of model, the builder also reads a random 40 accepted entries.
- **Catch rate.** The 111 visible removals from checks three and four, hidden among 437 ordinary paragraphs from the same old copies. The rules as they stand list 29 (26%), after learning from check three's misses; frozen, they listed 25. **Pass mark: rules and accepted entries together have at least 40 (36%).** Of the 82 the rules miss, 37 have a paragraph in the reading pool, so the most this could reach is 66 (59%).
- A full read goes ahead only if both marks are met, and only after Sam has seen the real size of it.

## What the reader trial found

Run 2026-12-29. Evidence: `data/reader-trial/read.jsonl`. Both marks met.

- **Accuracy.** Of 1,000 random unlisted paragraphs the first reader marked 169, the second reader accepted all 169, and both final reviewers agreed on 168 (99%).
- **That figure flatters.** The reviewers are the same model as the reader and see its reason, and the readers had called many of these marks borderline. The builder read 40 of the 169: 39 hold up under the rubric, three of them only just (38 CFR 3.400(j)(3), 42 CFR 425.609(b)(2)(i)(A), 45 CFR 1357.50(d)(4)(ii)). One does not: 26 CFR 54.4975-11(a)(10) sets a 1977 deadline, but plans that met it keep their status today.
- **Catch rate.** Rules and accepted entries together have 48 of 111 visible removals (43%), against 29 (26%) for the rules as they stand. By years: 25 of 67 and 23 of 44. Readers marked a paragraph from 23 of the 43 removals they were shown.
- **Still short of half.** The original target was more than half of visible removals.
- **The second reader added almost nothing.** It turned down 1 of 253 marks. In a full read its effort is better spent on a random check.
- **What a full read would mean.** At 169 per 1,000, about 6,300 new entries (roughly 5,400 to 7,200), more than the 4,770 dated entries now listed. About 300 readers at 125 paragraphs each.

## The full read, by Codex

Planned 2026-12-29, before any of it was run. Sam asked for the full read to run on Codex instead. `codex-read/README.md` has the steps, models and pass marks. A different maker's model reads, so the trial is repeated first on the same 1,500 paragraphs: rules and marks together must again find at least 40 of the 111 past removals. A stronger model then checks a random 600 marks and is told to argue that each is still in force. At least 95% must be upheld, and it must turn down at least 80% of 40 passages already known to be live, so that a checker who agrees with everything is caught. If either fails, the entries are not used.
