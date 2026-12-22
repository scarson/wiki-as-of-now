<!-- ABOUTME: Design proposal for research retrieval quality — missed answers, weak hosts, unlabeled sources, and a candidate set that is not fully shown. -->
<!-- ABOUTME: Records the measurements, options with dispositions, a recommended order, and the decisions only Sam can make. Nothing here is implemented. -->

# Retrieval quality — design proposal

**Status:** Proposal for Sam's review. No code until sign-off.
**Date:** 2026-12-22
**Scope:** search, fetch and triage in `src/research/`, the stored research pack, and how the worksheet and show-your-work page present sources.
**Evidence:** [online-eval batch 1](../plans/online-eval/batch-2026-07-18.md) and [batch 2](../plans/online-eval/batch-2026-07-19.md), the [search-backend comparison](2026-06-21-brave-vs-tavily-search-backend-research.md), and a measurement over the gold corpus made for this proposal (below).

## Recommendation

In this order:

1. **Send triage 8,000 characters of each page instead of 4,000.** One constant. In the measurement below, 4 of 19 known answers lay past the current cut and none lay past 8,000.
2. **Label sources by type, by rule, never by model.** The compliance contract already requires this and nothing does it today.
3. **Decide how to show the full candidate set.** The public About page says we show it. We do not, and the fix may conflict with Brave's terms.
4. **Search once more with a recent date filter**, and measure it in batch 3.

Do not add ranking boosts for "official" hosts or a block-list of weak hosts yet. The reasons are under the options.

## The problems

**1. The answer is on the page but the model never sees it.** Triage receives the first 4,000 characters of each page (`perPageChars` in `src/research/model-config.ts`).

I fetched the 29 distinct evidence URLs in `test/gold/answers.json` through the project's own fetcher and looked for each recorded quote in the extracted text:

| Result | Pages |
|---|---|
| Distinct evidence URLs | 29 |
| Fetched | 21 |
| Quote located in the text | 19 |
| Quote starts within the first 4,000 characters | 15 of 19 |
| Quote starts within the first 8,000 characters | 19 of 19 |

Limits: 19 pages is a small sample, the gold corpus leans towards defence and infrastructure, and a quote that starts just inside the cut can still be truncated. The direction is clear; the 21% miss rate is not precise.

**2. Current pages are not favoured.** No date filter is sent to Brave. For PCI Express in batch 1, the official host was found twice, but every page retrieved predated the June 2025 release, so all four cards repeated the old expectation.

**3. Weak hosts sit beside strong ones with no distinction.** Batch 1 relied on `baike.baidu.com`, a user-edited encyclopedia, although TSMC's own release existed. Batch 2 produced `usthadian.com` and `handwiki.org`. HandWiki is now excluded as circular, because most of it is copied from Wikipedia. The other two are weak, not circular.

**4. The full candidate set is not shown.** The guardrail "prefer primary/official sources; never hide the candidate set" says the full retrieved set is visible and sources are labeled by type. The About page repeats it. In practice:

- A page that failed to fetch leaves no trace.
- A page that was fetched but not proposed leaves no trace.
- No source carries a type label.

**5. Redirecting pages are dropped.** The fetcher rejects redirects, as designed. The earlier comparison put the loss at 2 of 120 Brave results. In the gold corpus it was 5 of 21 fetched pages, four of them on one host (`www.janes.com`). Those URLs were recorded by people, not returned by Brave, so the first figure is the better estimate for production.

## What the compliance contract allows

[The contract](../policy/wikipedia-genai-compliance.md) sets these limits:

- **Never hide the candidate set.** Weak sources may be labeled or ordered lower. They may not be removed because they are weak. Circular sources are a separate case: they are excluded because Wikipedia cannot cite itself.
- **The model has three jobs:** write neutral queries, triage real pages, point to a passage. Asking it to judge a publisher's reliability would be a fourth. Source types must therefore come from rules.
- **Ordering must be explainable.** The show-your-work guardrail lets the tool rank, provided the human can see why.

## Options

### Triage window

| Option | Effect | Disposition |
|---|---|---|
| A. 8,000 characters per page | Covers all 19 measured quotes | **Recommended** |
| B. Send whole pages | Up to 2 MB each; twelve could exceed the context window | Rejected |
| C. Pick passages by keyword overlap with the claim | Best coverage per token, but a selection step the human cannot see and new code to get wrong | Revisit if A is not enough |

Cost of A: twelve pages at 4,000 more characters is roughly 12,000 more input tokens. At Cloudflare's listed $0.10 per million input tokens for this model, that is about **$0.001 per claim**, or 6 cents a day at a cap of 50. The assembled prompt stays near 24,000 tokens against a 256,000-token window. The real risk is time: model calls have run into the 60-second limit in three separate episodes, and a longer prompt will not help. Batch 3 should record call durations.

### Source types

The design spec asks for five types: primary official, high-quality news, trade press, tertiary reference, low-confidence. Only part of that can be decided by rule:

| Label | Rule |
|---|---|
| Government | Restricted suffixes such as `.gov`, `.mil`, `.gov.uk`, `.gc.ca` |
| User-edited | A short list of wikis, forums and Q&A sites, for example `baike.baidu.com` |
| Press-release wire | A short list, for example `businesswire.com` |
| Unclassified | Everything else |

"Official" is relative to the claim: `pr.tsmc.com` is official for TSMC and for nobody else. No host list can express that. **Recommended:** ship these four labels and leave most sources honestly unclassified. A wrong "high-quality" badge would do more harm than no badge.

Of the 23 distinct hosts in the gold evidence, this would label two as government and one as a wire. That is thin coverage. The value lies in flagging user-edited sources and in meeting the contract truthfully.

Labels can be computed when a page is displayed, so existing packs get them and nothing stored changes.

**Rejected for now:** boosting official hosts in the search order, because we cannot identify them reliably. A block-list of weak hosts is rejected outright, because it hides candidates.

### Full candidate set

To show every page, the pack must record each retrieved URL with its outcome: proposed, not proposed, or failed with a reason. That needs a nullable column on `research_packs`, where null means "not recorded" for older packs.

**The conflict.** Brave's terms bar storing search results "in whole or in part" beyond transient use. The recorded decision to accept that risk rested on storing only URLs the tool had fetched, verified, and offered as citations. Unproposed and unfetched URLs are none of those. They are Brave's results.

| Option | Contract | Brave terms |
|---|---|---|
| A. Store every URL with its outcome | Met | Goes beyond the accepted risk |
| B. Store outcomes per host, plus counts: "12 found, 3 could not be opened, 5 proposed" | Partly met; honest about what is missing | Much smaller exposure |
| C. Store nothing more, and correct the About page | The page becomes true, but the contract is still unmet | No change |

**Recommended: B, with the About page corrected in the same change.** A is the literal reading of the guardrail and is a fair choice if you extend the earlier risk decision. C alone leaves the contract unmet, and the contract cannot be weakened without your sign-off.

### Freshness

Brave accepts `freshness` with `pd`, `pw`, `pm`, `py`, or a date range such as `2025-01-01to2026-12-22`.

| Option | Effect | Disposition |
|---|---|---|
| A. Filter every query | Loses resolutions older than the range, such as the 2020 cancellation that settled a 2025 claim in batch 2 | Rejected |
| B. Repeat the first query with a range from the anchor year to today | One more metered search per claim; adds recent pages without removing any | **Recommended** |
| C. Ask the model to put the current year in its queries | Free but unreliable, and edges towards presupposing the answer | Rejected |

B needs a reserved share of the 12 candidate slots, or earlier queries will fill them first.

### Redirects

Following redirects safely means re-checking each hop for scheme, private address and circular host, with a hop limit. **Recommended: leave it deferred.** The best estimate of the loss is 2%, and this is security-sensitive code. Batch 3 can now count `redirect_not_allowed` failures if the outcome counts above are stored, and that number should decide it.

## How we would know it worked

Run batch 3 after the window and freshness changes, and compare with batches 1 and 2:

- answers found per record (batch 1: 4 of 10; batch 2: 9 of 9);
- packs with no cards (batch 1: 2; batch 2: 0);
- share of cards from user-edited hosts;
- model-call duration and timeouts.

Batches use different claims, so differences are directional. To attribute an effect, change the window first and the date filter second.

## Decisions for Sam

1. Raise the triage window to 8,000 characters?
2. Candidate set: store per-host outcomes and counts, store every URL, or only correct the About page?
3. Are the four rule-based labels enough, given that most sources will read "unclassified"?
4. Spend one extra search per claim on recent pages?

## Reasoning trail

- **The window was not on the original list.** The batch reports framed the misses as search failures. Measuring where known quotes sit on their pages showed that some misses can happen after a successful search.
- **The candidate-set change was nearly built.** It looked like a plain bug: a public statement that the code does not honour. Reading the recorded Brave decision showed that the obvious fix goes past what was accepted, so it is a decision, not a fix.
- **Official-host boosting was the starting idea** and the name of this work item. It fell away once "official" turned out to depend on the claim's subject.
- **Still uncertain:** whether 8,000 characters holds outside defence and infrastructure pages; whether Brave's date filter uses the publication date or the crawl date, which matters for old pages that get re-crawled; and how often the K9 Thunder shape occurs, where the right search term is absent from the article. Nothing here fixes that last one.
