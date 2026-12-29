<!-- ABOUTME: How the expired-passage list was built and measured, including dead ends, judgment calls and open doubts. -->
<!-- ABOUTME: Results of the sealed test are in docs/final-check.md; this file explains the reasoning around them. -->

# Methodology

## The question

Which passages in the Code of Federal Regulations have, by their own words, run out? Two things have to be measured: how many listed passages really have (precision), and how many of the passages agencies later removed as obsolete were on the list beforehand (catch rate).

## Main choices, and why

**Fixed rules, no model.** Every listing must be explainable by pointing at words in the passage and an official document. A rule can be read, tested and repeated; a model's opinion on a politically sensitive topic cannot. Models were used only as reviewers of random samples, and to look up official documents for the table of ended agencies and programs. Each table row holds the document's exact words.

**"This date has passed", not "this rule is dead".** Tax rules for 1987 still decide 1987 disputes. The rubric therefore judges the claim we make and nothing more.

**A new detector rather than a widened old one.** WikiAsOfNow looks for sentences whose claims have probably gone stale ("as of 2019, the company plans…"). Regulations fail differently: explicit windows, one-time deadlines and dead references. Reusing the shape (pure functions, injected date, spans pointing at evidence) but not the word lists let the old detector stay unchanged as the yardstick.

**References need two facts.** A target missing from today's CFR is not enough, because many "missing" sections are typing errors or belong to another code. A reference is listed only when the change history or an old edition shows the section existed.

**Whole agencies held back.** Agencies write in house styles, so random passages from the same agency would leak style into the test. 59 of 147 agencies were chosen by a hash of their name before any text was downloaded. Tools count their findings but do not show them.

## What practice rounds taught

Each round drew fresh random passages from the agencies we were allowed to see. Reviewers saw the passage, the reason and the rubric, never the code.

| Kind | Rounds, share right |
|---|---|
| Passed dates | 89%, 90%, 82%, 91%, 83%, then 97% (112 of 116) |
| Dead references | 78%, 92%, 94%, then 95% (95 of 100) |
| Ended agencies and programs | 88% (79 of 90), 84% (101 of 120), then 93% (111 of 120) |

Passages already used for tuning always score higher (94% to 100%), so only first readings are quoted.

Lessons that changed the rules:

- **A date after "before" usually sorts things rather than ending them.** "Vessels built before 1975" is a live rule about old vessels. Headings of this shape were the largest source of mistakes. Only closed activities stay: tax and cost-reporting years, services, discharges, reports, distributions, expenditures.
- **Lists survive the loss of one member.** A dead section at the end of a range, or one abolished agency among three, leaves the sentence working. Ranges are listed only when every section in them is gone.
- **Programs have tails.** Closed loan programs still have loans, and closed immigration programs still have cases. Programs with a live tail were left out of the table altogether, at a known cost in catches.
- **Being named is not being relied on.** "As amended by", clause titles, citation titles and definitions name an ended thing without giving it work.

## Considered and dropped

- *Everything that mentions an old year.* Tens of thousands of hits, mostly history and citations.
- *Agencies that only changed their name.* The successor is the same body, so "has ended" would be misleading.
- *Bare abbreviations of ended agencies.* Too many stand for something else.
- *"Licenses issued prior to X" headings.* Agencies did remove some of these as obsolete, but a licence can outlive its issue date and the text does not say otherwise. Listing them would claim more than we can show.
- *Accident-year headings in insurance tax rules.* Losses from those years can still be open.
- *"One year from the compliance date of this part".* It has expired, but the date is in another document. Reading compliance dates out of Federal Register notices is a possible next step.

## Fairness notes and slips

- While designing the reader for removal explanations, one listing of 2017–2020 rule introductions was printed that included sentences from held-out agencies. Those are agencies' explanations, not our findings, and that period is not part of the final check. It is recorded because the rule was to avoid such exposure.
- The ended-program table was widened from statutes, by researchers told not to open regulations or any rule that cleans up obsolete text, and to use only proof dated before the final check's window. It inevitably covers subjects the held-out agencies regulate.
- During one removals review a reviewer opened another reviewer's working file with the passages of a different batch. It held no answers and was discarded. Reviewers now keep working files in private folders.

## Still uncertain

- Reviewers are AI models. Two that agree may share a blind spot, and a regulatory lawyer might draw the line elsewhere.
- Agencies clean up unevenly. Text they removed is a convenient yardstick but not a random sample of expired text.
- Many removals called "obsolete" are moves, mergers or policy changes, with nothing in the words to detect. The catch rate is reported with and without them.
- The table of ended agencies and programs is long but cannot be complete.

## With more time

An expert's reading of 300 passages; compliance dates resolved from Federal Register notices; dead references to the US Code; and a scheduled refresh.
