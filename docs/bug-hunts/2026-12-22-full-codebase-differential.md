# Bug Hunt Report — Differential

**Date:** 2026-12-22 · **Commit:** `3c2d762` (tip of `dev`) · **Method:** `bug-hunter-differential` skill

## Scope

All production TypeScript under `src/` and `workers/research/`, plus `migrations/` and both wrangler configs. Intent was checked against `docs/pitfalls/implementation-pitfalls.md`, section 4 of the compliance contract (`docs/policy/wikipedia-genai-compliance.md`), and the relevant design docs, plans and handoffs. Decisions already recorded as accepted are not reported as bugs.

**What "Reproduced: yes" means here.** The real modules were run from throwaway scripts outside the repo, on the pinned Node 26. Each entry names anything that was faked. Platform behaviour (queue autoscaling, dead-letter routing) comes from Cloudflare's documentation and was not observed on the live deployment, which was not contacted.

**Limits.**
- The clone is shallow, so `git blame` stops at boundary commit `bf6ca33` for many lines. Blame is cited only where it goes past that.
- Not read: `src/app/page.tsx`, `NavAuthChip.tsx`, the about/privacy pages, `layout.tsx`, the `api/auth/logout` and `api/auth/state` routes, and the end of `CaptureForm.tsx`.

## Relationships Examined

- **Source-fetch contract vs production fetch wiring:** every 3xx is rejected, so fetched URL == verified URL == cited URL — **violated** (DIFF-01)
- **Count-at-commit cap vs consumer deployment config:** consumer invocations are globally sequential — **violated** (DIFF-02)
- **Seeder/producers vs consumer cap:** work that cannot commit is not paid for — **violated** (DIFF-03)
- **Kill-switch retry vs queue retry budget:** paused messages survive the pause — **violated** (DIFF-04)
- **Seeder over-select vs cron:** every eligible, unpacked claim is eventually seeded — **violated** (DIFF-05)
- **Pack write path vs pack read path:** every committed pack is readable — **violated** (DIFF-06)
- **Capture route vs lookup route:** two routes doing the same fetch-and-persist share one abuse gate — **violated** (DIFF-07)
- **Citation URL vs citation metadata:** both describe the same source — **violated** (DIFF-08)
- **Pageview client vs sibling Wikimedia clients:** an upstream error is never returned as data — **violated** (DIFF-09)
- **Seed-list header vs entries:** a fresh header implies a complete list — **violated** (DIFF-10)
- **Target parser vs ingest endpoint:** an accepted URL resolves to the page it names — **violated** (DIFF-11)
- **Lane identity check vs lane self-heal:** every exclusion reconciles the stored verdict — **violated** (DIFF-12)
- **Pipeline dispositions vs transparency legend:** every emitted reason has a label — **violated** (DIFF-13)
- **Zero-card packs vs the show-your-work link:** the dropped set is always reachable — **violated** (DIFF-14)
- **Reference count vs references built:** the disclosure count equals the `<ref>`s produced — **violated** (DIFF-15)
- **Marker detection vs marker highlighting:** a detected marker is highlighted where it matched — **violated** (DIFF-16)
- **Sentence segmentation vs context-echo splitter:** both agree on what a full sentence is — **violated** (DIFF-17)
- **Year governance vs dateline suppression:** a dateline sentence reaches the dateline rule with the dateline year — **violated** (DIFF-18)
- **Batch size accounting vs queue byte limits:** measured size == bytes sent — **violated** (DIFF-19)
- **Single vs batch enqueue gates:** both compose the same gate (`gateResearchEnqueue`) — held
- **Claim-key computation across producer, seeder, worksheet and pack route** — held
- **Pack insert vs ledger insert:** atomic and idempotent together — held
- **Provider vs pipeline query bounds:** same limits and helpers — held
- **Quote check vs quote-context slicing:** same normalization and page cap — held
- **Surfaceable-pack read across the research, transparency and API surfaces** — held
- **`canonicalizeUrl` vs `isCircularSource` host handling, before redirects** — held (after redirects, see DIFF-01)
- **`parseWikiTarget(wikipediaArticleUrl(t)) == t`** — held for 20,000 generated titles over a punctuation-heavy alphabet
- **Row types vs SQL columns; session issue vs verify; cookie write vs read** — held on reading
- **Account deletion vs consumer re-seeding a stub user** — accepted limitation (deletion design §4.3), not reported

## Bugs

### DIFF-01: Redirects are followed in production, though the fetcher's contract is to reject them
**Location:** `workers/research/index.ts:53-54` and `src/research/source-fetch.ts:318-324` (no `redirect` option passed) vs `src/research/source-fetch.ts:270,340-343` (3xx rejected)
**Severity:** critical
**Reproduced:** yes, in real `workerd` (Miniflare) with the production lambda; the outbound network was faked
**Invariant violated:** Any 3xx is rejected, so the URL fetched, verified and shown to the human is one URL.
**Evidence:** The research-engine design §2 specifies `redirect:"error"` and concludes "fetched == verified == proposed URL". Neither the fetcher nor the wiring sets it, so the runtime default (`follow`) applies and the 3xx branch is reached only by test fakes. In the repro, `https://news.example/r` returned a 302 to `https://en.wikipedia.org/wiki/Dam`. The production wiring returned `ok: true` with the Wikipedia text, and `researchClaim` produced a verified card citing `news.example`. A 302 to a plain-`http` loopback URL was also followed. Adding `redirect:"manual"` to the same lambda gave `redirect_not_allowed`. The search-backend evaluation (`docs/design/2026-06-21-brave-vs-tavily-search-backend-research.md`) found this same auto-follow in its own harness and assumed production behaved differently.
**Impact:** The SSRF guard, https-only rule, per-host cap and circular-source exclusion all check only the pre-redirect URL. Wikipedia or a mirror can be presented as independent evidence. `global_fetch_strictly_public` should still limit private-address reach; the repro does not test that, because the fake network intercepts everything.
**Fix note:** Rejecting redirects will drop some sources that currently succeed. The evaluation measured about 2% of Brave URLs.

### DIFF-02: The daily cap relies on a sequential consumer, but the config allows concurrent ones
**Location:** `workers/research/wrangler.jsonc:25-32,55-57,77-79` (no `max_concurrency`) vs `src/queue/research-jobs.ts:124-125,266-284` and `src/quota/reconcile.ts:41`
**Severity:** significant
**Reproduced:** partly. The race was reproduced against the real store; concurrent invocation in production was not observed
**Invariant violated:** At most one consumer invocation runs at a time, so count-then-insert is race-free.
**Evidence:** `max_batch_size: 1` makes one invocation sequential, not the queue. Cloudflare's docs say consumers scale out by default when `max_concurrency` is unset. With caps of 2 per user and 3 global, six interleaved `handleResearchMessage` calls committed 6 packs. The repo contradicts itself: the wrangler comment (lines 65-69) derives the cron interval from "the sequential consumer", while the go-live plan says "Queues autoscaling makes realistic drain minutes either way".
**Impact:** Per-user and global caps can be overrun, defeating pitfall GATE-2 (enforce spend at the sequential consumer). Cross-message per-host politeness is also not guaranteed.
**Fix note:** `max_concurrency: 1` restores the stated design, but makes the worst-case drain time (about 5.8 h per the config comment) real.

### DIFF-03: Over-cap claims are fully researched and then discarded, and that spend is not recorded
**Location:** `src/queue/research-jobs.ts:204` (research runs) vs `src/queue/research-jobs.ts:272-284` (cap checked afterwards); producer at `workers/research/index.ts:86-95`
**Severity:** significant
**Reproduced:** yes, with the real seeder, handler and store and a stub counting research calls
**Invariant violated:** Work the cap will refuse is not paid for, and spend is recorded where it occurs.
**Evidence:** The seeder sends up to 50 claims attributed to `u_admin`, whose cap is 10 a day, with no quota check. With 60 eligible claims, three same-day ticks made 150 research calls and committed 10 packs; the 40 discarded each time were seeded again. Separately, when triage failed after 3 searches, the run left 0 ledger rows and an audit entry with no usage. `src/research/pipeline.ts:35` says "nothing ran to meter" in that case.
**Impact:** Up to 140 of 150 daily research runs can be wasted AI and search spend once the backlog exceeds the cap. The docs accept the limited *yield* and the `quota_exceeded` rows as expected; I found nothing acknowledging the *spend*. The first production tick recorded 4 such drops beside 10 commits.

### DIFF-04: Pausing with the kill switch sends queued work to the dead-letter queue
**Location:** `workers/research/index.ts:98-103` vs `workers/research/wrangler.jsonc:75-80` (`max_retries: 3`, dead-letter queue, no `retry_delay`)
**Severity:** significant
**Reproduced:** partly. The real handler was driven by a simulated retry budget; dead-letter routing is from Cloudflare's docs
**Invariant violated:** "Paused work is not lost — it resumes when the switch is turned off."
**Evidence:** The handler calls `retry()` with no delay on every message. Each retry consumes the budget of 3, so a message is dead-lettered after 4 deliveries. Nothing consumes the dead-letter queue, and the runbook describes no redrive.
**Impact:** Any pause longer than a few redeliveries drops user-enqueued work, although the user was told it was queued. Seeded claims recover on a later tick.

### DIFF-05: The seeder permanently starves once its first 150 rows are packed
**Location:** `src/queue/seed.ts:11-22,60-90` vs `workers/research/wrangler.jsonc:71` (cron enabled)
**Severity:** significant
**Reproduced:** yes
**Invariant violated:** Every eligible, unpacked claim is eventually seeded.
**Evidence:** The query takes the first `limit * 3` rows by `page_id` and only then filters out packed claims. The comment says this is sufficient "ONLY while no scheduled job continuously drains and re-seeds the queue". The cron was enabled later, in `dd31bd6`. With 170 eligible claims the ticks seeded 50, 50, 50, 0, 0, leaving 20 never seeded.
**Impact:** Background research silently stops while work remains, which looks the same as the "idle tick is normal" state described in the go-live handoff. At 10 packs a day this takes about 15 days of a stable backlog.

### DIFF-06: A quote that passes the length check can make its whole pack permanently unreadable
**Location:** `src/research/verbatim-check.ts:25-29` (normalized length) and `src/research/verify-proposal.ts` (stores the raw quote) vs `src/db/research-packs.ts:115-123` (raw length)
**Severity:** significant
**Reproduced:** yes, end to end through the real pipeline, handler and store
**Invariant violated:** Every pack the write path commits is readable.
**Evidence:** The write side measures the quote after whitespace collapsing, zero-width stripping and NFC. The read side applies the same 300 limit to the raw quote. A quote of 287 normalized and 340 raw code points was accepted and committed; `getPack` then returned `pack_unreadable`, losing the valid second card too.
**Impact:** Packs are write-once and the seeder treats the claim as done, so it is never re-researched and all its evidence is lost, after the quota was charged. It needs a long quote with irregular whitespace or invisible characters, so it should be uncommon.

### DIFF-07: The lookup route bypasses the capture route's rate limit and origin check
**Location:** `src/app/api/articles/lookup/route.ts:17-34` vs `src/app/api/queue/capture/route.ts` (origin guard, rate limiter, then `lookupAndPersist`)
**Severity:** significant
**Reproduced:** yes, with both real route handlers, a limiter that always refuses, and a stubbed Wikimedia fetch
**Invariant violated:** Anonymous requests that trigger a live Wikimedia fetch and D1 writes pass the same abuse gate.
**Evidence:** Both routes call `lookupAndPersist`. With the limiter refusing, capture returned 429 with no Wikimedia call, and lookup returned 200 with one. From a foreign origin, capture returned 403 and lookup returned 200. The capture-throttle design scopes itself to the capture route and does not mention lookup.
**Impact:** The throttle protecting Wikimedia (compliance guardrail G14, responsible automated access) is avoided by calling the other URL. On reading, `POST /api/easy-win` and `GET /api/seed-lists/[topic]` also fan out to Wikimedia without a limiter.

### DIFF-08: Opening a second source can pair one source's title with another's URL
**Location:** `src/app/worksheet/components/WorksheetClient.tsx:22-25,60` vs `src/app/worksheet/components/SnippetAssembler.tsx:15-33`
**Severity:** significant
**Reproduced:** yes, by rendering the real components in jsdom
**Invariant violated:** The URL and the metadata in a generated citation describe the same source.
**Evidence:** The citation URL is the first opened card in *card order*, not opening order. The assembler has no `key`, so its typed title, publisher and date persist when the URL changes. After opening card B, typing "Title of B" and then opening card A, the citation became `|url=https://a.example/1 |title=Title of B`.
**Impact:** The editor can copy a false citation into Wikipedia, against guardrail G2 (citations built from the source's real metadata).

### DIFF-09: Pageview API errors are stored as zero views
**Location:** `src/ingest/pageviews.ts:41-43` vs `src/ingest/wikimedia.ts:198-200`
**Severity:** minor
**Reproduced:** yes
**Invariant violated:** An upstream error is raised, never returned as data.
**Evidence:** Only 404 is handled. JSON error bodies with status 429, 500 and 503 each returned `0`, whereas the article client throws on any non-ok status. Through `getOrRefreshSeedList`, a throttled article was saved with 0 views and not refetched six days later.
**Impact:** Under throttling, popular articles sink to the bottom of the seed list for a week.

### DIFF-10: A failed seed-list refresh is served as fresh for seven days
**Location:** `src/ingest/seed-topics.ts:60-78,95-99` vs `src/db/seed-lists.ts:54-68`
**Severity:** minor
**Reproduced:** yes, by injecting one insert failure
**Invariant violated:** A fresh header implies a complete entry list.
**Evidence:** The header, including `refreshed_at` and `entry_count`, is written before the entries are deleted and reinserted one by one. After a failure on the second insert, a request five days later did not refresh and returned `entryCount` 3 with 1 entry. The file header assumes "one writer per topic", but a public GET triggers the refresh; two concurrent first requests made one fail on the `(topic, rank)` constraint.
**Impact:** A truncated list for up to a week, or a spurious 503.

### DIFF-11: Non-English Wikipedia URLs are accepted, then looked up on English Wikipedia
**Location:** `src/app/queue/parse-wiki-target.ts:15` vs `src/ingest/wikimedia.ts:43`
**Severity:** minor
**Reproduced:** yes
**Invariant violated:** An accepted URL resolves to the page it names.
**Evidence:** The parser accepts any `*.wikipedia.org` host and keeps only the title; the client always queries `en.wikipedia.org`. `https://de.wikipedia.org/wiki/Gift` is queried as English "Gift", which is a different subject (German "Gift" means poison). `test/app/parse-wiki-target.test.ts` deliberately accepts other-language hosts, so acceptance is intended; the silent switch of article is the bug.
**Impact:** The user gets a wrong article or a confusing 404, with no indication the language was ignored.

### DIFF-12: A page that fails the lane's identity check is refetched on every read
**Location:** `src/ingest/easy-win-lane.ts:77-80` vs `src/ingest/easy-win-lane.ts:99-104,112`
**Severity:** minor
**Reproduced:** yes
**Invariant violated:** Every exclusion reconciles the stored verdict; the comment at line 112 says "for every case".
**Evidence:** The identity-mismatch branch returns before the reconcile step. Three lane reads made three fetches and surfaced nothing, and the stored verdict stayed `easy_win`.
**Impact:** Each such page permanently uses one of the lane's 25 fetch slots, and remains eligible for the seeder and enqueue gate.

### DIFF-13: Two pipeline drop reasons have no label
**Location:** `src/research/pipeline.ts:188,195` vs `src/transparency/reason-labels.ts:13-29`
**Severity:** minor
**Reproduced:** yes
**Invariant violated:** Every reason the pipeline emits has a legend entry.
**Evidence:** `malformed_url` and `capped` both render as "Candidate dropped (reason not recognized)". The legend was built from the quote-check and source-fetch reasons only.
**Impact:** The show-your-work page reports a normal, known outcome as unrecognized.

### DIFF-14: The show-your-work page is unreachable when every candidate was dropped
**Location:** `src/app/worksheet/components/WorksheetClient.tsx:27-29` vs `src/app/worksheet/components/WorksheetClient.tsx:37-42` and `src/app/articles/[id]/transparency/page.tsx`
**Severity:** minor
**Reproduced:** yes (a zero-card view renders nothing); a search of `src/` found no other link to the page
**Invariant violated:** The dropped candidate set is always reachable.
**Evidence:** The component returns null for zero cards before rendering the only link to the transparency page.
**Impact:** The dropped set and query log are hidden exactly when they matter most, against guardrails G6 (show the work) and G7 (never hide the candidate set).

### DIFF-15: Two cards from one URL are disclosed as two references, but one is built
**Location:** `src/app/worksheet/components/WorksheetClient.tsx:22,64` vs `src/app/worksheet/components/SnippetAssembler.tsx:23-33`
**Severity:** minor
**Reproduced:** yes, in jsdom
**Invariant violated:** The disclosed reference count equals the references built.
**Evidence:** The count is the number of opened *cards*, while the assembler builds a single `<ref>`. The pipeline allows two proposals per host with no URL de-duplication. Opening one shared URL gave "added 2 references" with one `<ref>`. The duplicate React key also logs an error.
**Impact:** The mechanical edit summary is wrong. It is editable, so the human can correct it.

### DIFF-16: The marker highlight is missing or misplaced for some detected claims
**Location:** `src/worksheet/stale-marker.ts:13` vs `src/detector/markers.ts:42-51`
**Severity:** minor
**Reproduced:** yes
**Invariant violated:** A detected marker is highlighted where the detector matched it.
**Evidence:** Detection is case-insensitive and word-bounded and returns the lowercase phrase; highlighting uses a plain case-sensitive `indexOf`. Of 231 candidates from the committed fixtures, 2 get no highlight ("Scheduled for…", "Expected to…"). A constructed "Goodwill Industries will…" is highlighted inside "Goodwill"; that did not occur in the fixtures.
**Impact:** Cosmetic: a missing or misplaced underline on the worksheet.

### DIFF-17: Neutral queries are dropped when a context sentence starts with an abbreviation
**Location:** `src/research/pipeline.ts:65-76` (used at `src/research/workers-ai-provider.ts:85`) vs `src/detector/parse.ts:27`
**Severity:** minor
**Reproduced:** yes for a constructed sentence; no real dropped query was observed
**Invariant violated:** The echo filter treats as a "full sentence" what the parser does.
**Evidence:** The parser keeps "U.S. Army officials awarded…" whole. The filter splits on every period followed by a space, producing the "sentence" `U.S.`, so any query containing `U.S.` is dropped. In the fixtures, 24 of 231 candidates have a fragment that is not a parser sentence, but only 8 fragments are five words or shorter, so the practical rate is low.
**Impact:** Fewer searches for affected claims. If every query is dropped, the claim gets a write-once `no_proposals` pack.

### DIFF-18: An earlier incidental year defeats dateline suppression
**Location:** `src/detector/detect.ts:74-76` vs `src/detector/suppress.ts:94-107`; also `src/detector/governs.ts:97` vs `src/detector/suppress.ts:15-17`
**Severity:** minor
**Reproduced:** yes, including one fixture sentence
**Invariant violated:** A sentence opening with a past dateline is scored on that dateline's year, so Rule 1 suppresses it.
**Evidence:** The suppression comment says the chosen year is the dateline, but the detector picks the *earliest* governed year. "In December 2021, the Fluor Corporation reported that it had invested … since 2011, and that NuScale was expected to go public in 2022…" is flagged with anchor year 2011. Separately, the non-leading dateline pattern lacks the month and day tokens its sibling has: "… 12 km. In 2017, work began." is dropped, while "… In March 2017, …" is flagged. I found neither case among the recorded DET-1 to DET-3 gaps.
**Impact:** Occasional false-positive claims carrying a misleading anchor year.

### DIFF-19: Batch size limits count characters, not bytes
**Location:** `src/queue/research-jobs.ts:361` vs the byte limits it is compared with (`MAX_BATCH_BYTES`, `MAX_MESSAGE_BYTES`, same file)
**Severity:** minor
**Reproduced:** partly. The undercount was reproduced; the queue rejecting the message was not
**Invariant violated:** The measured size equals the bytes sent.
**Evidence:** `JSON.stringify(msg).length` counts UTF-16 units. A 360,189-byte message passed the 128 KB skip check.
**Impact:** An oversized message could fail the whole `sendBatch` instead of being skipped. It needs a very long non-ASCII "sentence", so reachability is low.

## Design Concerns

- **Message validation is looser than what the consumer uses.** `src/queue/research-jobs.ts:151-159` does not check `claimText`, `sectionHeading` or `year`. A message without them throws and retries instead of taking the documented acknowledge-as-malformed path (reproduced). All current producers send valid messages.
- **The freshness check fails open.** A missing revision timestamp yields `NaN < window`, so the verdict is `easy_win` (reproduced; `src/ingest/wikimedia.ts:136` vs `src/safelane/eligibility.ts:25`). The API is asked for the timestamp on every call, so this should not occur in practice.
- **A transient category-probe failure becomes a stored `human_only` verdict** in the lane, while other transient failures deliberately leave the verdict alone. It fails safe.
- **Candidate ids change on every re-lookup,** because `insertCandidates` deletes and reinserts (`src/db/articles.ts:77-83`). An open worksheet URL or selection stops resolving when anyone recaptures the page.
- **`normalizeForVerbatim` is not idempotent** (reproduced: `"e\n \ne"`). No harmful case was found.
- **The prompt builder flattens only some fields.** `src/research/workers-ai-provider.ts:49-51` flattens the title and context but not the section or claim, although its comment covers all interpolated values.
- **The SQLite test executor accepts an `undefined` binding as NULL** (reproduced). I did not check D1's behaviour; if it rejects `undefined`, tests would miss that class of error.

## Suggested testing-pitfalls additions

Not applied, because this hunt was read-only apart from this file:

- Test injected-transport modules once through the *production* wiring in `workerd`. Fakes returning a 302 hid DIFF-01.
- When code comments rely on a platform setting, such as a sequential consumer, assert that setting in the wrangler config test (DIFF-02, DIFF-04).
- Property-test that anything the write path accepts can be read back (DIFF-06).
