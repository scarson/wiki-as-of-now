<!-- ABOUTME: Bug-hunt report from the five-pass (contract, sibling, failure-mode, concurrency, error-propagation) review of all production code. -->
<!-- ABOUTME: Each finding carries file:line evidence, a severity, and whether it was reproduced by running the code. -->

# Bug Hunt Report

## Scope

**Date:** 2026-12-22. **Commit:** `3c2d762`. **Status:** DONE_WITH_CONCERNS (see "Limits of this hunt").

All production TypeScript under `src/` and `workers/research/`, the wrangler configs, and `migrations/`.
Test files were not read. All five passes were performed:

1. Contract violations
2. Cross-sibling pattern violations
3. Failure modes
4. Concurrency
5. Error propagation

Settled decisions were checked against the implementation pitfalls (`docs/pitfalls/implementation-pitfalls.md`),
section 4 of the compliance contract (the guardrails G1-G16, `docs/policy/wikipedia-genai-compliance.md`), and
the design notes. They are not reported as bugs.

**What "Reproduced" means here.** *Yes* means the shipped function, route or component was executed and showed the
behavior. Database cases ran on better-sqlite3 with the repository schema; UI cases ran the real components in
headless Chromium with stubbed API responses; queue and redirect cases ran in Miniflare/workerd. Nothing was run
against the live site, Wikimedia, Brave or Workers AI.

**Count:** 27 bugs: 0 critical, 14 significant, 13 minor. All 27 have a reproduction, but five are partial (MP-12, MP-13,
MP-22, MP-23, MP-27); each entry says which part was not observed.

## Bugs

Findings are numbered MP-1 to MP-27 and grouped by the pass that found them.

---

## Pass 1: Contract violations

### MP-1: Source fetch follows redirects that the design says must be rejected
**Location:** `src/research/source-fetch.ts:318-324` and `:340`; `workers/research/index.ts:53-54`
**Severity:** significant
**Evidence:** The research-engine design (`docs/design/2026-06-06-research-engine-design.md`, decision D4) requires
`redirect: "error"`, rejecting every 3xx. The fetch init contains only `headers` and `signal`, and the worker passes
it straight to global `fetch`, whose default is `follow`. The `redirect_not_allowed` branch therefore never sees a
3xx. The Brave/Tavily evaluation note records the same fault in its own harness and fixes it there, not here.
**Impact:** The scheme/host guard, the circular-source exclusion and the per-host cap are checked only against the
first URL. A search hit that redirects to a Wikipedia mirror is read as an independent source, and the evidence card
cites a URL that is not the page the quote was verified on. `global_fetch_strictly_public` limits the private-network
risk but none of the above.
**Reproduced:** yes. `fetchSourceText` returned `ok: true` with the text of the 302 target. workerd's default
`fetch` also reported `redirected: true`.
**Found in:** Pass 1 — Contract violations

### MP-2: Safe-lane wikitext scan is quadratic on crafted input
**Location:** `src/safelane/wikitext-signals.ts:15`, `:16`, `:27`, `:32`
**Severity:** significant
**Evidence:** Pitfall SAFE-1 requires linear-time scans of untrusted wikitext. Four patterns are superlinear:

| Input | Size | Time |
|---|---|---|
| `{{` followed by spaces (line 32) | 4,000 / 8,000 chars | 2.3 s / 10.1 s |
| repeated `<!--`, never closed (line 15) | 100,000 / 200,000 chars | 2.3 s / 12.0 s |
| repeated `[[category:a\|` (line 27) | 100,000 / 200,000 chars | 1.8 s / 8.4 s |
| repeated `<nowiki>`, never closed (line 16) | 200,000 / 400,000 chars | 0.6 s / 2.4 s |

**Impact:** Anyone can save such text on a user or sandbox page and submit its title to the anonymous lookup or
capture route. About 8 KB of spaces burns roughly ten seconds of Worker CPU per request. The easy-win lane runs the
same scan on each re-fetched page.
**Reproduced:** yes (timings above, Node 26 on the hunt machine; the 8 KB row timed the regex copied verbatim).
`wtf_wikipedia` parsing is also superlinear on unclosed comments (about 1.9 s at 32,000 chars), so fixing only our
regexes leaves a third-party residual.
**Found in:** Pass 1 — Contract violations

### MP-3: Suppressed historical sentences are still flagged when the year is old enough
**Location:** `src/detector/suppress.ts:70`; `src/detector/score.ts:42`
**Severity:** significant
**Evidence:** The penalty comment says 100 outweighs `temporalRisk`, "ensuring a fired suppression rule drops even
old claims". The total is `asOfYear - year + strength - 100`, so it stays positive once the claim is about a century
old. As of 2026, "In 1926, the council announced plans to build a bridge." scores 2 and is flagged; the 1915 version
scores 13.
**Impact:** Plain historical narration is flagged as a stale claim and can be sent to metered research. The affected
range grows by one year every year. The accepted detector residuals (pitfalls DET-1 to DET-3) do not cover this.
**Reproduced:** yes, for 1915, 1924 and 1926. The 1950 control was suppressed correctly.
**Found in:** Pass 1 — Contract violations

### MP-4: A verified quote can make its whole research pack permanently unreadable
**Location:** `src/research/verbatim-check.ts:25-29`; `src/research/verify-proposal.ts:29`; `src/db/research-packs.ts:120-123`
**Severity:** significant
**Evidence:** The check limits the *normalized* quote to 300 code points, the card stores the *raw* quote, and the
reader rejects any pack with a raw quote over 300. A 357-character quote with doubled spaces normalizes to 298,
passes, is stored, and then fails to read.
**Impact:** Every card in that pack is lost. Packs are write-once and `packExists` still returns true, so the claim
is never researched again at that revision. The metered spend is wasted.
**Reproduced:** yes. `verifyProposal` returned a card; `getPack` returned `pack_unreadable`.
**Found in:** Pass 1 — Contract violations

### MP-5: The kill-switch sends paused work to the dead-letter queue
**Location:** `workers/research/index.ts:98-103`; `workers/research/wrangler.jsonc:27-30`, `:56`, `:78`
**Severity:** significant
**Evidence:** The comment promises that paused work "is not lost — it resumes when the switch is turned off". The
handler calls `m.retry()` with no delay, and `max_retries` is 3. After three quick retries the message moves to the
DLQ, which has no consumer. Cloudflare documents four-day retention for a DLQ without a consumer.
**Impact:** Turning the switch on for more than a few moments drops every queued user request. Users were already
told their research was queued.
**Reproduced:** yes. With the real worker bundle in Miniflare and the switch on, the message moved to `research-dlq`
"after 4 failed attempts" within 8 seconds.
**Found in:** Pass 1 — Contract violations

### MP-6: The cron seeder stops finding work once the first 150 claims are packed
**Location:** `src/queue/seed.ts:22`, `:69-72`
**Severity:** significant
**Evidence:** The SQL `LIMIT` of three times the batch size runs in a fixed order *before* packed claims are filtered
out. The code comment and the queue-transport design both say this is valid only while no scheduled job re-seeds. The
production config now has an 8-hourly cron (`workers/research/wrangler.jsonc:71`).
**Impact:** Once the first 150 rows in page order are packed, scheduled research stops for every later claim, with no
error. Claims at the front that never commit are re-seeded every tick.
**Reproduced:** yes. With 200 eligible claims, seeds per tick were 50, 50, 50, 0, 0. Fifty were never selected.
**Found in:** Pass 1 — Contract violations

### MP-7: Confirming a second source puts one source's title on another source's URL
**Location:** `src/app/worksheet/components/WorksheetClient.tsx:22-25`, `:60`
**Severity:** significant
**Evidence:** The comment says "first opened source", but `openedList` is in card order, not open order. The
`SnippetAssembler` has no `key`, so its typed title, publisher and date survive when the URL changes.
**Impact:** Confirm card 2, type its details, then confirm card 1. The citation becomes card 1's URL with card 2's
title and publisher. The editor may paste a false citation into Wikipedia, which defeats guardrail G2 (citations come
from the real source).
**Reproduced:** yes, in Chromium: `|url=https://one.test/a |title=Title of TWO |publisher=Two Press`.
**Found in:** Pass 1 — Contract violations

### MP-8: Neutral queries are dropped when nearby text contains an abbreviation
**Location:** `src/research/pipeline.ts:69-74` (also applied by `src/research/workers-ai-provider.ts`)
**Severity:** minor
**Evidence:** `echoesContextSentence` splits after any `.`, `!` or `?`. "It began in 2015. U.S. officials said…"
yields the "sentence" `U.S.`, so every query containing "U.S." counts as echoing a full sentence.
**Impact:** Good queries are dropped. If all are dropped, the run ends as a write-once `no_proposals` pack.
**Reproduced:** yes, for "U.S." and "No. 4".
**Found in:** Pass 1 — Contract violations

### MP-9: The stale-marker highlight misses or marks the wrong word
**Location:** `src/worksheet/stale-marker.ts:13`
**Severity:** minor
**Evidence:** The detector matches markers case-insensitively on word boundaries. The highlighter uses a plain,
case-sensitive `indexOf`.
**Impact:** "Planned to open…" gets no highlight. "Goodwill Games organisers will meet" highlights the "will" inside
"Goodwill".
**Reproduced:** yes, both cases.
**Found in:** Pass 1 — Contract violations

### MP-10: Lead-section claims produce a broken edit summary
**Location:** `src/worksheet/disclosure.ts:16`
**Severity:** minor
**Evidence:** Lead claims have an empty heading. The detector handles this ("Appears in the lead"); this template
does not.
**Impact:** The summary offered for pasting begins "Updated ; added 1 reference."
**Reproduced:** yes.
**Found in:** Pass 1 — Contract violations

---

## Pass 2: Cross-sibling pattern violations

### MP-11: One network failure aborts the whole easy-win lane
**Location:** `src/ingest/easy-win-lane.ts:61-73`; `src/ingest/wikimedia.ts:176`
**Severity:** significant
**Evidence:** The route comment (`src/app/api/easy-win/route.ts:16-18`) says per-page Wikimedia failures are "never
rethrown". The lane catches only typed errors, and `fetchArticle` does not wrap a rejected `fetch`, which throws a
plain `TypeError`. The Brave client and the source fetcher both map this case.
**Impact:** A connection reset on one page turns the whole lane into a 500 and hides up to 24 healthy pages. Lookup
and capture return 500 where they should return a retryable 503.
**Reproduced:** yes. With page 1 rejecting and page 2 healthy, `getEasyWinLane` rejected.
**Found in:** Pass 2 — Cross-sibling pattern violations

### MP-12: Rate-limited Wikimedia responses are stored as zero views or an empty category
**Location:** `src/ingest/pageviews.ts:39-41`; `src/ingest/category-members.ts:50`
**Severity:** significant
**Evidence:** `fetchArticle` checks `res.ok`; these two clients do not. A 429 or 500 with a JSON body yields 0 views
or an empty member list.
**Impact:** A burst of 429s during a refresh, which makes up to 200 sequential pageview calls, writes a wrong ranking
that is served as fresh for seven days.
**Reproduced:** in part. Both functions returned `0` and `[]` for a stubbed 429. The seven-day effect follows from
the refresh logic exercised in MP-17.
**Found in:** Pass 2 — Cross-sibling pattern violations

### MP-13: AI and search clients leak untyped errors, and search has no timeout
**Location:** `src/research/ai-client.ts:49`; `src/research/brave-search.ts:44`
**Severity:** minor
**Evidence:** The AI client says it maps *any* failure to `ProviderUnavailableError`, but a null result throws
`TypeError`. The Brave client maps transport and HTTP errors but not a non-JSON or null 200 body. The AI call and
source fetch have timeouts; the Brave call does not.
**Impact:** Outages are audited as `unexpected_error` instead of `provider_unavailable`. A hung search holds the
consumer until the platform ends it.
**Reproduced:** yes for the untyped errors. The missing timeout is by inspection.
**Found in:** Pass 2 — Cross-sibling pattern violations

### MP-14: A JSON body of `null` crashes three routes
**Location:** `src/app/api/feedback/route.ts:23`; `src/app/api/abuse-report/route.ts:25`; `src/app/api/sources/open/route.ts:23`
**Severity:** minor
**Evidence:** Lookup, capture and batch enqueue read the body with `?.` and return 400. These three do not.
**Impact:** An unhandled `TypeError` and an opaque 500 instead of the JSON 400.
**Reproduced:** yes, all three handlers threw.
**Found in:** Pass 2 — Cross-sibling pattern violations

### MP-15: A renamed page is re-fetched on every lane read
**Location:** `src/ingest/easy-win-lane.ts:77-80`
**Severity:** minor
**Evidence:** Revision drift and a missing page prune the stored verdict so the page is not selected again. An
identity mismatch does not.
**Impact:** Each such page permanently takes one of the lane's 25 slots and costs a Wikimedia fetch and an audit row
per read. Its stored verdict also still passes the research-enqueue gate.
**Reproduced:** yes. Three consecutive reads each considered and demoted the same page.
**Found in:** Pass 2 — Cross-sibling pattern violations

### MP-16: Small sibling omissions in labels, prompts and lookups
**Location:** `src/transparency/reason-labels.ts:13-29`; `src/research/workers-ai-provider.ts:50`; `src/ingest/seed-topics.ts:94`; `src/app/worksheet/components/DisclosureSummary.tsx:22-26`
**Severity:** minor
**Evidence and impact:**
- The `capped` reason from `src/research/pipeline.ts:195` has no label, so the transparency page says "reason not
  recognized".
- The prompt flattens whitespace in the title and context to stop forged prompt structure, but not in the section
  heading or claim text (guardrail G15, untrusted content).
- `SEED_TOPICS["constructor"]` finds an inherited property, so that topic returns 503 instead of 404.
- "Copy edit summary" ignores a clipboard rejection. The sibling copy button reports it.

**Reproduced:** yes, all four. The prompt case used a hand-made heading with newlines; I did not show that parsing
real wikitext can produce one.
**Found in:** Pass 2 — Cross-sibling pattern violations

---

## Pass 3: Failure modes

### MP-17: A failed seed-list refresh is served as fresh for seven days
**Location:** `src/ingest/seed-topics.ts:60-79`; `src/db/seed-lists.ts:54-68`
**Severity:** significant
**Evidence:** The header, with its new `refreshed_at`, is written first. The entries are then deleted and re-inserted
one statement at a time. The database port already offers an atomic `batch()`.
**Impact:** A failure part-way leaves a short or empty list that looks fresh. Two simultaneous refreshes also
collide on the primary key, and one visitor gets a 503.
**Reproduced:** yes. After a failed third insert, a read six days later served 2 of 5 entries without refetching. The
concurrent case failed with `UNIQUE constraint failed`.
**Found in:** Pass 3 — Failure modes

### MP-18: A temporary outage becomes a permanent "nothing found" result
**Location:** `src/research/workers-ai-provider.ts:163-168`
**Severity:** significant
**Evidence:** Failed source fetches are dropped with no record. If every fetch fails, triage gets no pages and the
run ends as `no_proposals` with no dispositions. That outcome is written once and never retried. Pitfall AI-2
describes this same harm from a different cause.
**Impact:** A brief network problem permanently blocks research on that claim at that revision. The transparency page
says it shows everything "searched, selected, and dropped", but shows none of these candidates (guardrails G6/G7,
show the work).
**Reproduced:** yes. Two search hits that both timed out gave `no_proposals` with empty `dispositions`.
**Found in:** Pass 3 — Failure modes

### MP-19: A broken connection is treated as a complete source page
**Location:** `src/research/source-fetch.ts:369`, `:397-404`
**Severity:** minor
**Evidence:** When `read()` fails for a reason other than the timeout, the loop just stops and the partial text is
returned as success. A response with no body, such as a 204, throws `TypeError` outside the typed result and leaves
the timer running.
**Impact:** Valid quotes in the missing part are dropped as `quote_not_found` instead of `network_error`. The no-body
case fails the whole message.
**Reproduced:** yes, both.
**Found in:** Pass 3 — Failure modes

### MP-20: Valid model output is rejected when prose contains an earlier bracket
**Location:** `src/research/json-gate.ts:26-50`
**Severity:** minor
**Evidence:** Only the first `{` or `[` is tried. `Based on [PAGE 0], here is the result: {"queries":["a"]}` fails.
**Impact:** Two such replies in a row end as a permanent `no_proposals` pack.
**Reproduced:** yes.
**Found in:** Pass 3 — Failure modes

### MP-21: Pasting a non-English Wikipedia URL captures a different English article
**Location:** `src/app/queue/parse-wiki-target.ts:15`
**Severity:** minor
**Evidence:** Any `*.wikipedia.org` host is accepted and only the title is kept, but lookups always go to English
Wikipedia. `https://de.wikipedia.org/wiki/Gift` (poison) becomes the English article "Gift". Separately, a typed
title `A|B` is sent as two titles and only the first result is used.
**Impact:** The user silently gets the wrong article.
**Reproduced:** yes, at the parser and request-building level with stubbed responses.
**Found in:** Pass 3 — Failure modes

### MP-22: The freshness check passes when the revision timestamp is missing
**Location:** `src/safelane/eligibility.ts:25`; `src/ingest/wikimedia.ts:213`
**Severity:** minor
**Evidence:** An absent or invalid timestamp gives `NaN`, and `NaN < window` is false, so `recently_edited` is not
added. The gate is documented as fail-closed. `fetchArticle` validates the other fields but not this one.
**Impact:** A malformed response could put a just-edited page in the easy-win lane.
**Reproduced:** in part. The gate returned `easy_win` for a missing timestamp. I have no evidence that Wikimedia
omits the field.
**Found in:** Pass 3 — Failure modes

---

## Pass 4: Concurrency

### MP-23: The research consumer is assumed sequential but is not configured that way
**Location:** `workers/research/wrangler.jsonc:27-30`, `:56`, `:78`; `src/queue/research-jobs.ts:124-125`, `:266-281`
**Severity:** significant
**Evidence:** The quota cap is described as race-free because the consumer is sequential, and the design calls that
"load-bearing" for polite access (guardrail G14). `max_batch_size: 1` limits a batch, not the number of parallel
invocations. No `max_concurrency` is set, and Cloudflare documents that consumers then scale out automatically.
**Impact:** Parallel consumers each read the same count and all commit, so daily caps are exceeded. The per-host
limit no longer holds across claims. One claim can be researched twice, giving two `research.completed` audit rows
for one pack. Double spend on *redelivery* is an accepted residual; these effects are not.
**Reproduced:** yes, by running the shipped handler concurrently with a small database delay. With a cap of 1, four
packs were committed. A duplicated claim made two provider calls and two completion rows. Autoscaling itself is
taken from Cloudflare's documentation, not observed.
**Found in:** Pass 4 — Concurrency

### MP-24: Looking up an article again breaks open worksheets and can duplicate claims
**Location:** `src/db/articles.ts:77-106`
**Severity:** significant
**Evidence:** Each lookup deletes and re-inserts all candidates with new auto-increment ids, even when the revision is
unchanged. The statements are not batched, and there is no unique constraint.
**Impact:** Any anonymous visitor who looks up an article invalidates everyone else's `/worksheet/{id}` links and
pending enqueue requests for it. Two overlapping lookups store every claim twice until the next lookup.
**Reproduced:** yes. Ids went from 1-3 to 4-6 at the same revision. Two concurrent replacements left 6 rows instead
of 3 (with a small simulated database delay).
**Found in:** Pass 4 — Concurrency

### MP-25: The queue page can submit the same research more than once
**Location:** `src/app/queue/page.tsx:93-148`, `:166`, `:250`
**Severity:** minor
**Evidence and impact:**
- Nothing blocks a second submit while one is in flight. A double click sent two identical requests.
- The `r` shortcut ignores modifier keys. Ctrl/Cmd+R with a row focused blocks the page reload and starts metered
  research instead.
- Selections over 50 are sent in chunks. If a later chunk fails, the selection is kept, so a retry re-sends the
  chunks that succeeded.

**Reproduced:** yes, all three in Chromium. The third sent chunks of 50 and 10, then both again on retry.
**Found in:** Pass 4 — Concurrency

---

## Pass 5: Error propagation

### MP-26: Over-quota research is paid for and then thrown away
**Location:** `src/queue/research-jobs.ts:204`, `:271-281`; `workers/research/wrangler.jsonc:64-71`
**Severity:** significant
**Evidence:** The consumer runs all AI and Brave work before it checks the cap. The cron seeds 50 claims per tick, all
charged to the admin user, whose default cap is 10 per day.
**Impact:** With full seeding, about 40 claims in the first tick, and up to 50 in each of the next two, are
researched and discarded daily. The cap limits stored rows, not spend. The config comment notes that the first tick
uses up the quota, but not the cost. MP-23 makes this worse.
**Reproduced:** yes, for one tick: 50 provider calls, 10 packs, 40 `quota_exceeded` rows. The daily figure is derived.
**Found in:** Pass 5 — Error propagation

### MP-27: Enqueue errors hide what was already queued, and size limits count the wrong unit
**Location:** `src/queue/enqueue-candidates.ts:51-93`; `src/app/api/queue/enqueue-research/route.ts:85-87`; `src/app/api/research/[candidateId]/route.ts:89-108`; `src/queue/research-jobs.ts:361`
**Severity:** minor
**Evidence and impact:**
- If one send fails mid-batch, the route returns a bare 500 and loses the results for ids already queued, so the
  user retries them all.
- The single-claim route has no `try/catch` and no missing-queue check; the batch route has both.
- Batch sizes are measured in UTF-16 units but compared with byte limits. A 180,278-byte message passed the 131,072
  limit. A rejected `sendBatch` would fail that whole cron tick.

**Reproduced:** yes for the first and for the size check. The single-route gap is by inspection, and a real
`sendBatch` rejection was not observed.
**Found in:** Pass 5 — Error propagation

---

## Design Concerns

- **Lookup bypasses the capture throttle.** `src/app/api/articles/lookup/route.ts` does the same Wikimedia fetch and
  database writes as capture, with no rate limit or origin check. The throttle design note covers capture only and
  does not mention lookup. This also makes MP-2 and MP-24 easier to trigger.
- *(One concern was reported to the owner directly and is not published here.)*
- **The easy-win endpoint is an amplifier.** One anonymous request to `src/app/api/easy-win/route.ts` causes up to 25
  Wikimedia fetches and 25 audit rows, with no throttle.
- **Write-once packs make every false negative permanent.** MP-4, MP-8, MP-18 and MP-20 all end this way. Separating
  "found nothing" from "could not look" would reduce the harm of all four.
- **`recently_edited` never expires.** It is stored as the verdict for a revision and changes only on a new lookup, so
  a page captured within 15 minutes of an edit stays human-only.
- **Client pages parse JSON before checking the status.** For example, `src/app/queue/page.tsx:64` reports an HTML
  error page as "Could not reach the server".

## Considered and dropped

- **Edit-summary reference count does not update:** it always starts at 1, and only one citation is built, so it is
  correct.
- **A deleted user recreated by an in-flight job, and the per-user cap resetting after re-registration:** both are
  documented as accepted in the account-deletion design. The leftover `pending` provider value has no production
  reader.
- **`malformed_url` has no label:** the provider filters proposals to URLs it already fetched, so it should not occur
  today.

## Limits of this hunt

- Cloudflare's autoscaling (MP-23) and DLQ retention (MP-5) come from its documentation.
- Queue contents, production quota settings and actual spend were not inspected.
- The concurrency reproductions add a small delay to local SQLite to mimic D1 latency. They show the interleaving is
  possible, not how often it happens.
- The testing-pitfalls document was left unchanged, because this hunt was read-only apart from this report. Two
  additions would have caught several findings: assert the fetch init (`redirect`) as well as the response handling,
  and time untrusted-text scans at two or more input sizes.
