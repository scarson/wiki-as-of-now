<!-- ABOUTME: Session handoff — full-codebase review and fixes on pull request 66, unmerged; decisions waiting for Sam. -->
<!-- ABOUTME: Successor to session-handoff-2026-07-19.md; covers the autonomous session of 2026-12-22 to 2026-12-28. -->

# Session handoff — full-codebase review, on pull request 66 — 2026-12-28

Successor to [session-handoff-2026-07-19.md](session-handoff-2026-07-19.md). Sam asked for as much high- and
medium-value work as possible and for it to run autonomously, so choices below marked "my choice" have not been
reviewed by Sam.

## Headline state

- **Everything is on [pull request 66](https://github.com/scarson/wiki-as-of-now/pull/66)**, branch
  `claude/dreamy-pascal-uz5y6s`, base `dev`. It is a draft and **not merged**. `dev` is merged in up to 373d69d.
- **Classification: Review**, because it touches source fetching, rate limits and spending caps, and upgrades Next.js.
- **Merging deploys dev and applies two migrations** there: `0011_page_and_day_indexes.sql` (two indexes) and
  `0012_research_failures.sql` (one new table). Neither changes existing rows. Releasing to `main` does the same in production.
- **Tests:** 1,242 node and 91 worker tests pass, with type check, lint and production build.
- Nothing is running, and no agent holds unfinished work.
- A security review was given to Sam directly. It has open items and is kept out of this public repository. Ask Sam for it
  before working on authentication, abuse limits or deployment settings, and keep details out of commits and pull requests.

## What was done, and where it is written down

| Work | Record |
|---|---|
| Bug hunt by four reviewers: 38 problems, 37 fixed | [Consolidated report](../bug-hunts/2026-12-22-full-codebase-consolidated.md) |
| Page and accessibility review at desktop and phone width | [UI review](../bug-hunts/2026-12-22-ui-review.md) |
| Detector: fewer false flags, new phrases, version 1.1.0 | [Error analysis](../design/2026-12-22-detector-error-analysis.md) |
| Database: two indexes, cost of each request | [Database report](../performance/2026-12-22-database-and-request-cost.md) |
| Compliance contract checked against live Wikipedia pages | [Re-verification](../policy/2026-12-22-policy-reverification.md) |
| Search quality proposal, nothing built | [Retrieval design](../design/2026-12-22-retrieval-quality-design.md) |
| Three-way support label proposal, nothing built | [Categorical label design](../design/2026-12-22-categorical-support-design.md) |
| Dependencies: 120 advisories down to 5, none critical or high | `package.json` |
| Lessons: queue concurrency, redirects, retries, untrusted-text scans | [Implementation pitfalls](../pitfalls/implementation-pitfalls.md), [testing pitfalls](../pitfalls/testing-pitfalls.md) |

`CLAUDE.md` and `AGENTS.md` had empty project sections; these are now filled in.

## Decisions waiting for Sam

### Policy (most urgent)

1. **The compliance contract is out of date.** Wikipedia's rule on AI-written articles became a policy on 2026-12-05, the
   core sentence we quote is gone, and an AI agent policy dated 2026-12-20 also covers coding agents. The product still
   complies. The re-verification report has 13 ready-to-apply amendments. Agents may not apply them without Sam's
   sign-off. The About page also still says "guideline".
2. **`CLAUDE.md` and `AGENTS.md` say a fetch tool invented the 44–2 vote tally. The tally is real.** The example should be
   corrected with the contract.

### Before or soon after merging

3. **Stored empty results.** Some "no evidence" packs were written when nothing had been read. Purge them, or change the
   gate version, or accept them. Purging deletes stored rows, so it needs explicit approval.
4. **Re-look-up listed articles before seeding again.** Rows from detector 1.0.0 stay until an article is captured again. Claims
   whose target year changes lose the link to their earlier pack.
5. **Limits I chose:** runs without a result have a daily budget equal to the pack caps, per user and in total; a claim is not
   seeded after 8 failed runs within 7 days; 10 minutes between retries; 10 seconds for a search call; pages read to 512
   nested elements.
6. **Which Workers plan is in use?** A full easy-win list makes 102 database queries and a 50-claim request 200. The free
   plan allows 50 per request.

### Product

7. **Non-English Wikipedia URLs** open the English article with the same title. Recommended: refuse with a clear message.
8. **Home page wording** tells signed-in users to request research, but only the easy-win list has that control.
9. **"Provider unavailable"** is shown for claims that nobody has researched.
10. **`POST /api/feedback`** has no control in the interface.
11. **Two malformed model replies in a row** store a permanent empty result.
12. **Detector questions,** including two gold labels: section 7 of the error analysis.
13. **The two design proposals** each end with a "Decisions for Sam" section.
14. **User-Agent contact:** does Sam control `wikiasofnow.com`? Requests for source pages name it as the contact address.

### Carried over

- Optional check of account deletion in production.
- Approval to delete the local branch `claude/laughing-chaplygin-ce1c13`.
- The capture throttle question from July is mostly settled: every anonymous route that reaches Wikimedia is now rate
  limited. Requiring sign-in is still open.

## Where work units meet

- **Pull requests 67 to 72 landed on `dev` while this branch was open.** Two of them fixed problems this branch had also
  fixed: citation details (68) and the research-record link (70). `dev`'s version was kept both times. This branch adds
  page titles, copy-failure messages and per-card keys on top.
- **Retry behaviour changed three times.** 1fe6115 made outages retryable without a limit; a355d33 added the limit, and b6d8911
  reworked it. Do not revert the later two alone.
- **The capture rate limit was built twice.** `src/app/api/fetch-budget.ts` is the one kept.
- **Individual hunter reports describe the code at 3c2d762.** Use the consolidated report for current status.
- **The UI review lists nine unfixed items.** Items 1, 4, 5 and 9 have since been fixed.

## Not verified

- A deployed queue under load, and live Brave and Workers AI calls.
- Whether each new test fails without its fix, checked as a set. Tests were seen failing before most fixes, but Sam
  stopped the systematic check.
- The second-model review ("codex gate") could not run in this environment. Two separate review agents did it instead, one
  on the earlier commits and one on the later ones. The fixes for the second review (b6d8911 to a148f9b) have tests but
  no review of their own.
- The detector's 52% to 71% improvement was judged by one agent, not blind, on the examples used to write the rules.
- Screen readers were not listened to.

## Next steps, in order

1. Sam reviews and merges pull request 66, or asks for it to be split.
2. After the dev deploy: confirm migrations 0011 and 0012 applied, look up one article, request research on one claim, and
   check that a pack or a `research_failures` row appears.
3. Apply the policy amendments Sam accepts, then the tally correction.
4. Re-look-up listed articles, then settle the stored empty results (decision 3).
5. Run the 41-quote labelling test in the categorical label design. It decides whether that design is worth building.
6. Retrieval changes in the order the design gives.
7. Smaller cleanups with no decision needed: check the quota once per batch, and merge the easy-win list's two queries.

## Working notes

- **CI does not run when the branch conflicts with `dev`,** and nothing says so. If a push has no checks, look for a conflict first.
- **To run the built app without Cloudflare credentials,** copy `wrangler.jsonc` without the `ai` and `env` entries to a temporary file
  and use `wrangler dev -c <file> --persist-to <dir>`. The remote AI binding stops local start-up otherwise.
- **The production build needs `NODE_USE_ENV_PROXY=1`** in cloud containers, to download fonts through the proxy.
- **Run the node suite with `--maxWorkers=2 --testTimeout=20000`** when other work is using the machine; timing tests fail otherwise.
- `gh` porcelain commands fail in cloud sessions. Use `gh api`.
- The gstack safety hook is off at Sam's request.

## Continuation prompt

> WikiAsOfNow (Cloudflare Workers, Next.js 16, D1). Read `docs/plans/session-handoff-2026-12-28.md` first, then
> `docs/policy/wikipedia-genai-compliance.md` before touching detection, research, AI, audit-log or citation code. Check whether
> pull request 66 has merged. If it has, do step 2 under "Next steps". If not, check that it has no conflict with `dev` and that CI is
> green, and ask Sam about the open decisions. Do not apply policy amendments or purge packs without Sam's approval. Security
> review details stay out of this public repository.

## Review of this handoff

1. **Fresh agent:** report ids replaced by plain descriptions; commands and file names added.
2. **Recency bias:** added detector rows, the Workers plan question and the User-Agent contact from the first day.
3. **Seams:** added the overlaps with pull requests 68 and 70 and the two-step retry change.
4. **Working rules:** added the missing-CI and local-run notes.
5. **Loss of context:** added the limits chosen without review and the check that Sam stopped.
### Round 6 — public repository — 2 findings applied
Lens: everything here is world-readable, and some reviewed weaknesses are still open. Removed one line about a budget and
reworded the security item so that it names areas, not weaknesses. A second pass through all six rounds found nothing further.
