<!-- ABOUTME: Holistic (read-everything-then-reason) bug hunt over all production TypeScript, the research worker, and migrations. -->
<!-- ABOUTME: Each finding carries file:line evidence, an impact statement, and whether it was reproduced by running the code. -->

# Bug Hunt Report

## Scope

All production TypeScript under `src/` and `workers/research/`, both `wrangler.jsonc` files, and `migrations/`, at commit `3c2d762`. Every file was read before reasoning about any of them; `src/app/globals.css` was not read. Intent was taken from the implementation pitfalls, section 4 of the compliance contract, and the design docs, so documented decisions (stateless sessions, the `pending` user stub, advisory producer pre-check, rare double-spend on redelivery, DNS rebinding) are not reported as bugs.

**How findings were reproduced.** Throwaway scripts called the real modules against the real migrated SQLite schema. The network, the model and queue delivery were faked. The redirect finding was also run inside real `workerd` through Miniflare. Nothing touched the live site. "Reproduced: yes" means the stated behavior was observed. "By reading" means the logic was traced but not run.

**Result:** 9 significant, 13 minor, no critical. 16 were fully reproduced, 5 partly (H02, H04, H09, H17, H20, each saying which part), and 1 is by reading only (H16).

## Bugs

### H01 — Source fetches follow redirects, so the "any 3xx is rejected" guard never fires in production

**Location:** `src/research/source-fetch.ts:318-324` and `:340-343`; `workers/research/index.ts:53-54`
**Severity:** significant
**Reproduced:** yes, in Node and in `workerd`

**Evidence:** `fetchSourceText` calls `fetchImpl(url, { headers, signal })` with no `redirect` option, and the worker passes that straight to global `fetch`, whose default is `follow`. The 3xx check therefore only ever sees the final response. In `workerd`, the shipped call shape against a 302 returned status 200, `redirected: true`, and the target page's body. Through `verifyProposal`, a quote that exists only on the redirect target produced a verified evidence card carrying the original URL. The research-engine design (decision D4, line 282) requires every 3xx to be rejected. The existing tests pass because their fake transport returns the 302 directly.

**Impact:**
- Checks on scheme, blocked hosts and the per-host cap apply to the first URL only. `global_fetch_strictly_public` still limits reachable IPs, so this weakens one SSRF layer rather than opening the internal network outright.
- The Wikipedia/mirror exclusion (`src/research/source-exclusion.ts:39-49`) sees only the search-hit URL, so a hit that redirects to Wikipedia or a mirror can become evidence.
- The card names a URL that is not the page the quote was checked against.

**Fix note:** the design says `redirect: "error"`, but `workerd` rejects that value with a `TypeError` ("must be one of "follow" or "manual""). It would turn every source fetch into `network_error`. Use `redirect: "manual"`; `workerd` then returns the 302 and the existing check works. The Brave-vs-Tavily research doc (line 199) measured a 2% redirect loss for Brave under that policy.

### H02 — The queue consumer is not sequential, so the daily cap can be overrun

**Location:** `workers/research/wrangler.jsonc:25-32, 56, 78` (no `max_concurrency`); `src/queue/research-jobs.ts:266-292`
**Severity:** significant
**Reproduced:** partly. The overrun was reproduced; Cloudflare's concurrency default comes from its documentation

**Evidence:** The cap is count-then-insert, and the comments call it race-free because the consumer is sequential. `processBatch` is sequential only within one invocation. Cloudflare's Queues documentation says concurrency is enabled by default and that leaving `max_concurrency` unset scales invocations to the platform maximum. `max_batch_size: 1` makes each message its own invocation; it does not serialize them. With 40 handlers finishing research together and a per-user cap of 10, all 40 packs committed.

**Impact:** The per-user and global caps are not hard bounds under a backlog, which is what a 50-message cron seed creates. The per-host politeness that depends on sequential processing (G14) is lost for the same reason. The implementation pitfall GATE-2 (enforce the cap at the sequential consumer's commit) rests on the same assumption.

**Fix note:** set `max_concurrency: 1` on every consumer block. The 5.8-hour worst-case drain behind the 8-hour cron interval already assumes it.

### H03 — The quota is checked after the money is spent

**Location:** `src/queue/research-jobs.ts:204` (research runs) and `:266-281` (cap checked); `workers/research/wrangler.jsonc:65-71`
**Severity:** significant
**Reproduced:** yes

**Evidence:** `handleResearchMessage` runs the full model, search and fetch pipeline, then counts committed packs and discards the result if the cap is reached. Delivering 200 messages with a cap of 10 ran research 200 times and kept 10 packs. A discarded claim leaves no pack, so the next cron tick seeds it again: three simulated ticks in one day ran research 150 times for 10 packs.

**Impact:** Once enough eligible claims are stored, production cron can do about 140 full research runs a day that are paid for and thrown away. The config comment says the extra ticks cost "no yield", which is true but misses the spend. The daily cap bounds stored packs, not cost.

**Fix note:** check the cap before `researchClaim` as well as at commit, and size the seed to the remaining budget.

### H04 — Turning on the kill switch sends queued work to the dead-letter queue

**Location:** `workers/research/index.ts:98-103`; `workers/research/wrangler.jsonc:29, 56, 78`
**Severity:** significant
**Reproduced:** partly. The worker's calls were observed; the dead-letter step follows Cloudflare's documented retry contract

**Evidence:** While paused, the handler calls `m.retry()` with no delay on every message. The comment says paused work "resumes when the switch is turned off". Retries count toward `max_retries: 3`, after which a message moves to the dead-letter queue, which has no consumer. Running the real handler with the switch on requested an undelayed retry on every delivery, so a message is dead-lettered after four.

**Impact:** A pause of any real length drops all queued work. Cron-seeded claims are eventually re-seeded, but user requests vanish after the UI has said "Queued N for research".

**Fix note:** pause delivery at the queue (`wrangler queues pause-delivery`), or acknowledge and re-enqueue with a delay.

### H05 — The cron seeder permanently stops once its first 150 candidates are researched

**Location:** `src/queue/seed.ts:22, 62-72, 84`
**Severity:** significant
**Reproduced:** yes

**Evidence:** The query takes the first `limit * 3` rows ordered by `page_id`, and rows that already have packs are filtered out afterwards. With 170 eligible claims of which the first 150 were packed, it returned 0 seeds. The docstring says the fixed multiplier is sufficient only while no scheduled job drains the queue, but production now has `0 */8 * * *`.

**Impact:** After roughly 150 packed rows at the low end of the `page_id` order, scheduled research goes idle without any error, and claims on higher-numbered pages are never auto-researched. Re-captured articles at new revisions can temporarily unblock it.

**Fix note:** exclude packed claims in the query, or page through with a cursor. A SQL text join is not a safe exclusion, because claim keys are normalized first.

### H06 — Historical narration about years up to 1927 is flagged as stale

**Location:** `src/detector/suppress.ts:61-70`; `src/detector/score.ts:38-42`
**Severity:** significant
**Reproduced:** yes

**Evidence:** A fired suppression rule subtracts a fixed 100, while temporal risk is the claim's age in years. The comment says the penalty ensures "a fired suppression rule drops even old claims". With `asOfYear` 2026, "In 1910, the company planned to extend the line." had the rule fire and still scored 18. The same sentence with 1927 scored 1; with 1960 it was correctly dropped.

**Impact:** Railway, infrastructure and military history articles produce false positives of exactly the kind the rule exists to stop. Because score follows age, these sort to the top of the article's list. The cutoff moves forward a year every January.

**Fix note:** make a fired rule a veto (`total = 0`) instead of a large constant.

### H07 — An interrupted seed-list refresh is served as complete for seven days

**Location:** `src/ingest/seed-topics.ts:60-78, 96-99`; `src/db/seed-lists.ts:53-68`
**Severity:** significant
**Reproduced:** yes

**Evidence:** The refresh writes the header first, with a new `refreshed_at` and the full `entryCount`, then deletes and inserts entries one statement at a time. When the third insert failed, a request five days later still saw a fresh list: header count 6, rows served 2. The file header assumes one writer per topic, but any anonymous GET on a stale list starts a refresh. Two concurrent first requests gave one success and one `UNIQUE constraint failed` error, which the route returns as 503.

**Impact:** Any interruption during up to 200 sequential inserts leaves a truncated or empty topic list for a week, with no automatic repair.

**Fix note:** put the header, delete and inserts in one `db.batch`, which the executor now supports.

### H08 — Crafted wikitext makes the safe-lane scan and the parser take quadratic time

**Location:** `src/safelane/wikitext-signals.ts:13-17`; `src/detector/parse.ts:21`
**Severity:** significant
**Reproduced:** yes

**Evidence:** The comment and `<nowiki>` strippers use lazy patterns that rescan to the end of the text from every unclosed opener. Repeated `<!--` took 96 ms, 369 ms and 1,430 ms at 20, 40 and 80 KB. The article parser is worse on the same input: 426 ms, 1,782 ms and 6,137 ms at 10, 20 and 40 KB. This breaks the project's rule SAFE-1, that untrusted-input scans must be linear in input length. The existing performance test covers `{{` and `[[` spam only.

**Impact:** Anyone can put such text on a Wikipedia user page and submit that title, since capture and lookup accept any namespace and need no sign-in. A page well under 100 KB can consume the request's CPU budget, and the lookup route has no rate limit (H16).

**Fix note:** replace the strippers with a single forward `indexOf` scan, and bound or pre-strip input before the third-party parser.

### H09 — Re-capturing an article breaks every existing worksheet link and selection for it

**Location:** `src/db/articles.ts:83-105`; `src/worksheet/load-worksheet-view.ts:32-35`; `src/queue/enqueue-candidates.ts:53-56`
**Severity:** significant
**Reproduced:** yes, for the id change; the resulting 404 is by reading

**Evidence:** Capture deletes and re-inserts all of a page's candidates, even when the revision has not changed. The ids are AUTOINCREMENT, so identical candidates came back with new ids. Worksheets are addressed only by that id.

**Impact:** Research takes minutes, so users keep a worksheet open or bookmarked. If anyone, including an anonymous visitor, captures the same article meanwhile, that link returns 404 and lane selections come back `not_found`. The research pack still exists but is not reachable from the old link.

**Fix note:** leave rows untouched when revision and detector version are unchanged, or address worksheets by claim key.

### H10 — Two simultaneous captures of one article store every candidate twice

**Location:** `src/db/articles.ts:71-75, 83-105`
**Severity:** minor
**Reproduced:** yes

**Evidence:** The delete and inserts are separate statements. Two interleaved calls each inserting candidates `a` and `b` left `a, a, b, b`. The comment covers an interrupted call, not two concurrent ones.

**Impact:** The article page and lane show duplicate claims until the next capture. Claim keys still prevent duplicate packs.

### H11 — A temporary Wikimedia warning permanently removes an article from the easy-win lane

**Location:** `src/ingest/easy-win-lane.ts:99-104`
**Severity:** minor
**Reproduced:** yes

**Evidence:** A `clcategories` warning gives `blpProbe: "unknown"`, which yields `human_only`. At an unchanged revision that result overwrites the stored `easy_win` verdict. After one warned response, the next read with a healthy response considered 0 pages. Fetch failures at lines 66-71 deliberately keep the verdict because the cause may be transient; this case does not.

**Impact:** Excluding the page for that read is correct. Making it stick means the page leaves the lane and the cron seed until someone re-captures it.

### H12 — A title that now points to another page is re-fetched on every lane read

**Location:** `src/ingest/easy-win-lane.ts:76-80`
**Severity:** minor
**Reproduced:** yes

**Evidence:** The identity-mismatch branch returns without deleting the stored verdict, unlike the page-gone and drifted branches. Three reads made three fetches, and the page was still selected afterwards.

**Impact:** Each such page permanently uses one of the lane's 25 slots. Pages are taken in `page_id` order, so enough of them would hide eligible pages behind them.

### H13 — Pageview errors are stored as zero views

**Location:** `src/ingest/pageviews.ts:38-41`
**Severity:** minor
**Reproduced:** yes

**Evidence:** Only 404 is treated specially. A 429 with a JSON error body returned 0. A 5xx with a JSON body takes the same path.

**Impact:** A refresh makes up to 200 requests in a row, so throttling partway through is plausible. Affected articles sink to the bottom of the ranking, which is then cached for seven days.

### H14 — A response cut off mid-download is treated as a complete page

**Location:** `src/research/source-fetch.ts:397-404, 429-430`
**Severity:** minor
**Reproduced:** yes

**Evidence:** When `read()` throws for any reason other than the timeout, the loop breaks without recording a failure. A stream that failed after its first chunk returned `ok: true` with the partial text.

**Impact:** The dropped candidate is recorded as "Quote not found verbatim on the fetched page" when the real cause was a network failure. That misreports the reason to the user and inflates the audit count used as the hallucination signal.

### H15 — One quote with extra whitespace makes a whole research pack unreadable

**Location:** `src/research/verbatim-check.ts:25-29`; `src/research/verify-proposal.ts:29`; `src/db/research-packs.ts:116-123`
**Severity:** minor
**Reproduced:** yes

**Evidence:** The length limit is checked on the normalized quote, but the raw quote is stored, and the read path applies the limit to the raw one. A quote of about 249 normalized and 358 raw characters was accepted as `matched`; the stored pack then read back as `pack_unreadable`, although its other card was valid.

**Impact:** Packs are write-once and already charged, so all evidence for that claim and revision is lost. It needs the model to emit extra spacing or invisible characters in a near-limit quote, so it should be rare.

### H16 — The home page's lookup route bypasses the capture rate limit

**Location:** `src/app/api/articles/lookup/route.ts:17-35`; compare `src/app/api/queue/capture/route.ts:31-56`
**Severity:** minor
**Reproduced:** by reading

**Evidence:** Both routes call the same `lookupAndPersist`. Capture has a cross-origin refusal and a limit of 10 requests per 60 seconds per IP. Lookup, which the home page form uses, has neither. The capture-throttle design gives its reason as anonymous live Wikimedia fetches plus D1 writes, which applies equally here, and does not mention this route.

**Impact:** The throttle can be avoided by calling the other URL. This also amplifies H08.

### H17 — Pasting a non-English Wikipedia URL silently captures a different article

**Location:** `src/app/queue/parse-wiki-target.ts:15-25`; `src/ingest/wikimedia.ts:43`
**Severity:** minor
**Reproduced:** yes, for the parsing; the endpoint is a constant

**Evidence:** Any `*.wikipedia.org` host is accepted, but only the title is kept and the lookup always goes to `en.wikipedia.org`. `https://de.wikipedia.org/wiki/Gift` (poison) becomes a lookup of the English article "Gift". An existing test asserts that other-language hosts are accepted, so the acceptance is deliberate; dropping the language is the defect. Separately, `Foo|Bar` is accepted as one title although `|` separates titles in the MediaWiki API.

**Impact:** The user gets a wrong article, or a misleading 404, with no hint that the language was ignored.

### H18 — The transparency page lists search queries that were never run

**Location:** `src/research/workers-ai-provider.ts:152-161, 175`; `src/app/articles/[id]/transparency/page.tsx:117-121`
**Severity:** minor
**Reproduced:** yes

**Evidence:** Searching stops at 12 candidate URLs, at most 3 per query, but the provider returns every generated query. With 8 generated queries, 4 were issued and metered and all 8 were recorded. The page heads them "Search queries used".

**Impact:** The show-your-work record (G6) overstates the research in the ordinary case where each search returns enough results.

### H19 — Candidates dropped by the per-host cap show "reason not recognized"

**Location:** `src/research/pipeline.ts:195`; `src/transparency/reason-labels.ts:13-29`; `src/worksheet/reason-label.ts:7-20`
**Severity:** minor
**Reproduced:** yes

**Evidence:** The pipeline emits `capped`, which has no label. A third quote from one host rendered as "Candidate dropped (reason not recognized)". `malformed_url` is also unlabeled, though the current provider only proposes URLs it already fetched. The separate eligibility label map has no entry for `no_verdict` and shows the raw code.

**Impact:** The page that exists to explain drops cannot explain a routine one.

### H20 — The edit summary can state the wrong number of references

**Location:** `src/app/worksheet/components/WorksheetClient.tsx:22-25, 60-65`; `src/app/worksheet/components/DisclosureSummary.tsx:15-19`; `src/worksheet/disclosure.ts:16`
**Severity:** minor
**Reproduced:** partly. The duplicate-URL count and lead-section text were reproduced; the stale text is by reading

**Evidence:** Three related defects:
- `refCount` counts opened cards, but the assembler builds a reference for the first opened source only.
- Two quotes from one URL are allowed. Opening that single source gave a count of 2. The cards also share a React key.
- The textarea is seeded once with `useState(seeded)`, so opening another source later does not update it.

A claim in the lead section also produces "Updated ; added 1 reference."

**Impact:** The user may paste an inaccurate disclosure into Wikipedia. The text is editable, which limits the harm.

### H21 — The stale-phrase highlight is missing at sentence starts and can mark the wrong word

**Location:** `src/worksheet/stale-marker.ts:13`; compare `src/detector/markers.ts:42-51`
**Severity:** minor
**Reproduced:** yes

**Evidence:** The detector matches case-insensitively on word boundaries and stores a lowercase phrase. The highlighter uses plain `indexOf`. "Scheduled to open in 2019…" gets no highlight, and "Goodwill Corp will open a plant in 2020." highlights the "will" inside "Goodwill".

**Impact:** The user is shown nothing, or the wrong word, as the reason a claim was flagged.

### H22 — A comment opener inside `<nowiki>` hides a live dispute template from the gate

**Location:** `src/safelane/wikitext-signals.ts:13-17`
**Severity:** minor
**Reproduced:** yes

**Evidence:** Comments are stripped before `<nowiki>` blocks. In `<nowiki><!--</nowiki> {{POV}} text <!-- x -->` the literal opener pairs with a later real comment and removes the live template between them. The scan returned no codes; `{{POV}}` alone returned `dispute_template:POV`.

**Impact:** An article under dispute can pass as easy-win. It needs unusual or deliberate markup. The living-person category check does not depend on this scan. A single forward scan would fix this and the first half of H08.

## Design Concerns

- **"Sequential consumer" is a load-bearing assumption with no enforcement.** It is stated in `src/queue/process-batch.ts:6`, `src/queue/research-jobs.ts:124` and `:267`, GATE-2, and the cron-interval comment. A config test asserting `max_concurrency: 1` would turn it into a checked fact.
- **Injected transports hide platform defaults.** H01 passed its tests because the fake returned what the design assumed. The Brave-vs-Tavily evaluation hit the same trap and corrected its own harness, but not production.
- **The freshness gate fails open on a bad timestamp** (`src/safelane/eligibility.ts:25`). A missing or invalid timestamp makes the comparison `NaN < window`, which is false, so the page passes as `easy_win`; this was reproduced on the function. `fetchArticle` (`src/ingest/wikimedia.ts:213`) checks other fields but not the timestamp. It needs a malformed API response, but every other gate input fails closed.
- **A worksheet that was never researched says "provider unavailable"** (`src/worksheet/honesty-state.ts:45-47`, reproduced). The mapping is documented, so it is not listed as a bug, but article pages link to worksheets before any request exists, and the wording suggests an outage.
- **A re-login can leave a user row marked `pending`** (`src/db/users.ts:33-41`, reproduced). If a queued job recreates the stub after account deletion, a later login updates only the email, so the provider, subject and creation date stay wrong. Nothing in production looks users up by identity today.
- **Claim text and section heading are not flattened in the model prompt** (`src/research/workers-ai-provider.ts:50`), although the comment above says one-line fields prevent forged structure. The parser turned `<br>` into spaces in both fields when tested, so no exploit was found.

## Suggested pitfall notes

Not applied, because this hunt was read-only outside this file.

- Implementation: `workerd` supports only `follow` and `manual` for `redirect`; always pass `manual` when 3xx must be rejected.
- Implementation: Cloudflare queue consumers run concurrently unless `max_concurrency` is set, and `retry()` during a pause uses up `max_retries`.
- Testing: when a guard depends on a platform default, test it once in the `workerd` pool against a real response, not only through an injected fake.
