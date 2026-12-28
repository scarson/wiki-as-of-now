<!-- ABOUTME: Consolidated result of the 2026-12-22 full-codebase bug hunt: every finding of the four hunters and its outcome. -->
<!-- ABOUTME: Groups duplicates, names the fixing commit, lists open decisions, and records why the tests missed each bug. -->

# Full-codebase bug hunt: consolidated findings

**Date:** 2026-12-22, completed 2026-12-28
**Scope:** all production code in `src/` and `workers/` on `dev` at 3c2d762
**Hunters:** [exploratory](2026-12-22-full-codebase-exploratory.md) (EXP, 22 findings),
[holistic](2026-12-22-full-codebase-holistic.md) (H, 22),
[differential](2026-12-22-full-codebase-differential.md) (DIFF, 19),
[multipass](2026-12-22-full-codebase-multipass.md) (MP, 27). A [UI review](2026-12-22-ui-review.md) ran beside them.

The 90 findings describe 38 separate problems. 37 are fixed, one of them in part, and one needs a product
decision. None was a false positive. Commit ids are on the branch of pull request 66.

A separate security review was given to the owner directly and is not in this repository. Where a finding here has a
part that is still open for that reason, this file says so without details.

## Confirmed and fixed

### Research spending and lost work

| Problem | Found as | Fixed in |
|---|---|---|
| Queue consumers could run in parallel, so the daily cap could be overrun | EXP-5, H02, DIFF-02, MP-23 | ffe9d07 |
| The cap was checked only after the paid work was done | EXP-4, H03, DIFF-03, MP-26 | b6408b2 |
| Pausing research sent queued work to the dead-letter queue | EXP-7, H04, DIFF-04, MP-5 | 652f242 |
| Scheduled seeding stopped for good once the first 150 claims were researched | EXP-6, H05, DIFF-05, MP-6 | 9e6a7e7 |
| Queue message sizes were counted in characters, not bytes | DIFF-19, MP-27 (part) | 80e6108 |
| One failed send hid the results of a whole batch request | MP-27 (part) | 2298c30 |
| Repeated key presses or a double click sent the same request again | MP-25 | 60f6455 |

### Reading and quoting sources

| Problem | Found as | Fixed in |
|---|---|---|
| Redirects were followed although the design rejects them | EXP-2, H01, DIFF-01, MP-1 | a593e51 |
| Quotes wrapped across source lines failed verification | EXP-3 | ef3ed1a, 24596d3 |
| Valid pages with an unclosed head, or two names for one charset, were rejected | EXP-20 | ef3ed1a |
| A connection dropped mid-page counted as a complete page | EXP-11, H14, MP-19 (part) | a593e51 |
| A response without a body threw and retried the claim | EXP-14, MP-19 (part) | a593e51 |
| An outage was stored as a permanent "no evidence" result | EXP-13, MP-18 | 1fe6115, a355d33 |
| A quote with extra whitespace made its whole pack unreadable | EXP-15, H15, DIFF-06, MP-4 | 9e8a58d |
| Neutral queries were dropped when nearby text had an abbreviation | EXP-8, DIFF-17, MP-8 | 7b783de |
| Valid model output was rejected after a bracketed aside | MP-20 | 1fdab3b |
| AI and search errors were untyped, and search had no timeout | MP-13 | 0172ef8 |
| The research page listed queries that were never run | H18 | 278d052 |

### Articles, topic lists and the easy-win lane

| Problem | Found as | Fixed in |
|---|---|---|
| Looking an article up again changed claim ids and broke worksheet links | EXP-9 (part), H09, MP-24 (part) | 68360d1 |
| Overlapping lookups stored every claim twice | EXP-9 (part), H10, MP-24 (part) | 68360d1 |
| A half-finished topic-list refresh was served as complete for a week | EXP-16, H07, DIFF-10, MP-17 | 1dc694e, 060ef72 |
| Pageview errors were stored as zero views | EXP-17, H13, DIFF-09, MP-12 | 060ef72 |
| A page whose title moved was fetched again on every read | EXP-19, H12, DIFF-12, MP-15 | 256dfc8 |
| One API warning removed an article from the lane for good | H11 | 82a70aa |
| One network failure failed the whole lane | MP-11 | b5075ac |

### Safety checks and detection

| Problem | Found as | Fixed in |
|---|---|---|
| Crafted wikitext took quadratic time | EXP-1, H08, MP-2 | 7a29525, 70b1529 (in part; the rest was reported to the owner) |
| A comment opener inside `<nowiki>` hid a live dispute template | H22 | 7a29525 |
| A missing revision date passed the freshness check | MP-22 | 24dbd44 |
| Lookup and the lane had no rate limit | EXP-10, H16, DIFF-07 | 0adc6bd |
| Historical statements were flagged when the year was old enough | EXP-18, H06, MP-3 | 8223790 |
| An earlier year in the sentence defeated dateline handling | DIFF-18 | bde3641 |

### Worksheet and pages

| Problem | Found as | Fixed in |
|---|---|---|
| One source's title could be paired with another source's URL | EXP-12, DIFF-08, MP-7 | 23d7504 (pull request 68) |
| The edit summary miscounted references or named no section | EXP-22, H20, DIFF-15, MP-10 | 3e8b916, 4059168, 23d7504 |
| The stale phrase was unmarked, or marked inside another word | EXP-21, H21, DIFF-16, MP-9 | 8ee850c |
| Dropped candidates could not be reached when nothing survived | DIFF-14 | e5c6f92 (pull request 70) |
| Drop reasons had no label; small omissions in prompts, topics and copying | H19, DIFF-13, MP-16 | 8bf01f8, d2e8c39, 8d8d3e1, 4059168 |
| A JSON body of `null` gave a 500 | MP-14 | 96cf171 |

## Needs a decision

**A non-English Wikipedia URL looks up the English article of the same title** (H17, DIFF-11, MP-21).
`src/app/queue/parse-wiki-target.ts` accepts any language and an existing test pins that. Options: refuse other
languages with a clear message (recommended, because the captured article can be a different subject), or support them.

Design concerns raised by the hunters that also need the owner:

- **Existing empty packs.** Results stored before these fixes may say "no evidence" when nothing was read. They are
  write-once, so only a deliberate purge or a gate-version change makes those claims researchable again.
- **Two malformed model replies in a row** still store a permanent empty pack.
- **A claim nobody has researched** says "provider unavailable", which reads as an outage.
- **Queue message validation** does not check the claim fields. All current senders fill them.
- **An account row** can stay marked `pending` after a deletion and a later login.
- **A page captured soon after an edit** stays excluded until someone captures it again.

## Found while fixing

An independent review of the first fixes found three problems that they had introduced. All are fixed:

- **Unlimited retries.** Retrying unreachable claims (1fe6115) had no limit and could block seeding. Failed runs now
  have a daily budget, and claims that keep failing move to the back and then drop out (a355d33).
- **Joined text.** Reading wrapped lines as a browser does (ef3ed1a) let a quote cross some breaks that readers see (24596d3).
- **Hidden text.** The same change could reveal hidden text after an unclosed head in unusual markup (24596d3).

A second independent review covered the later commits. It found 11 problems, nine of them now fixed:

| Problem | Fixed in |
|---|---|
| A one-day outage of the search or model service removed healthy claims from seeding for good | b6d8911 |
| One user's failed runs could use up the failure budget of everyone | b6d8911 |
| A run that was cut off, or whose result could not be saved, was not counted | b6d8911 |
| A temporary failure on the second fetch of a page was stored as a permanent empty result | ecd7a7c |
| Two kinds of stale sentence were no longer flagged ("When completed in late 2022, …"; a revised date that has passed) | e8c7c72 |
| The detector took quadratic time on a sentence with many years | e8c7c72 |
| Some throttled Wikimedia replies counted as permanent errors | 969af45 |
| The easy-win list forgot which claims had failed to send | a148f9b |
| Text in `<template>`, `<datalist>` and `<title>` could be quoted | ecd7a7c |

Two are left. A claim stored in two Unicode forms gets up to twice the failed runs before it drops out of seeding, which the
daily budget still bounds. And text in `<noscript>`, `<iframe>` or a closed `<dialog>` can still match a quote, because some
readers do see it; the person must open the source in any case.

One effect remains by choice: pages with more than 512 nested or unclosed elements are read only up to that point.

The UI review lists items 1, 4, 5 and 9 as not fixed because they were outside its files. They have since been fixed in
68360d1, b5075ac, 8bf01f8 and b5075ac.

## Why the tests missed them

| Cause | Examples | Now covered by |
|---|---|---|
| A fake returned what the design assumed, hiding a platform default | redirects, consumer concurrency | Testing pitfalls: run such guards once on the real platform; assert platform settings in the config test |
| Tests counted stored results, not paid calls | cap checked after spending | Testing pitfall: count metered calls |
| Write and read paths were tested apart | unreadable packs | Testing pitfall: round-trip near every bound |
| Tests used one small data set | seeding stops after 150 | A test with more packed rows than the selection window |
| Only the first failure was tested, not what repeats of it cost | unlimited retries | Implementation pitfall GATE-5 (a retry must be bounded, counted and unable to block other work) |
| A test asserted the wrong behaviour | 429 and network errors as permanent failures | Those tests now use a lasting failure |
| Timing tests used delimiter spam only | quadratic scans | Growth tests on unclosed openers and whitespace runs |
