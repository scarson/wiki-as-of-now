# Bug Hunt Report — full codebase, exploratory (depth-first)

**Date:** 2026-12-22 · **Tree:** `dev` tip `3c2d762` · **Method:** `bug-hunter-exploratory`

## Scope

All production TypeScript in `src/`, plus `workers/research/` and `migrations/`.

**Explored deeply**, because they combine untrusted input, write-once state and metered spend:
`src/queue/*`, `workers/research/{index.ts,wrangler.jsonc}`, `src/quota/*`,
`src/research/{source-fetch,pipeline,workers-ai-provider,verbatim-check,normalize,verify-proposal}.ts`,
`src/db/{research-packs,articles,seed-lists}.ts`, `src/ingest/*`, `src/safelane/wikitext-signals.ts`.

**Read, less depth:** detector, auth, API routes, worksheet and queue UI.
**Skimmed or not read:** the about, privacy and layout pages, `AbuseReportForm.tsx`, `local-db.ts`.

**How findings were reproduced.** Throwaway scripts bundled the real modules with esbuild. They ran under Node
against the migrated in-memory SQLite, or under Miniflare/workerd where platform behavior mattered. No live
service was contacted. "Reproduced" means the wrong output was observed; "static" means derived from reading code.
The Node suite passes (992/992) with all of these bugs present. The workerd suite was not run.

**Settled decisions not reported:** DNS rebinding and IPv4-compatible IPv6 residuals, detector recall gaps
(DET-2/DET-3), PII-free user stub after account deletion, no JWT revocation, lane page cap, and other-language
URLs in `parseWikiTarget` (pinned by a test; see Design Concerns).

## Summary

| ID | Severity | Location | Bug | Reproduced |
|---|---|---|---|---|
| EXP-1 | critical | `src/safelane/wikitext-signals.ts:15,16,32` | Safe-lane scan is superlinear; a 6 KB page costs about 4 s CPU | yes |
| EXP-2 | significant | `src/research/source-fetch.ts:318` | Redirects are followed, not rejected | yes (workerd) |
| EXP-3 | significant | `src/research/source-fetch.ts:224` | Line-wrapped HTML makes genuine quotes fail | yes |
| EXP-4 | significant | `src/queue/research-jobs.ts:204,272` | Quota is checked after the metered work | yes |
| EXP-5 | significant | `workers/research/wrangler.jsonc:78` | Consumer concurrency is uncapped, so the "sequential" quota check races | race yes; autoscaling per Cloudflare docs |
| EXP-6 | significant | `src/queue/seed.ts:69-70` | Seeder permanently starves after 150 packed rows | yes |
| EXP-7 | significant | `workers/research/index.ts:101` | Kill-switch sends paused work to the DLQ | yes (Miniflare) |
| EXP-8 | significant | `src/research/pipeline.ts:70` | "U.S." counts as a sentence; valid queries dropped, empty pack committed | yes |
| EXP-9 | significant | `src/db/articles.ts:83` | Every lookup re-issues candidate ids; concurrent lookups duplicate rows | yes |
| EXP-10 | significant | `src/app/api/articles/lookup/route.ts` | Home-page lookup bypasses the capture throttle | static |
| EXP-11 | significant | `src/research/source-fetch.ts:398` | A dropped connection returns a truncated page as success | yes |
| EXP-12 | significant | `src/app/worksheet/components/WorksheetClient.tsx:25,60` | Opening a second source can pair one source's title with another's URL | static |
| EXP-13 | significant | `src/research/workers-ai-provider.ts:167` | Fetch failures vanish; an outage becomes a permanent "no evidence" pack | yes |
| EXP-14 | minor | `src/research/source-fetch.ts:369` | A null-body response throws and retries the whole claim | yes (workerd) |
| EXP-15 | minor | `src/db/research-packs.ts:121` | Quote cap measured differently on write and read; pack unreadable | yes |
| EXP-16 | minor | `src/ingest/seed-topics.ts:60,99` | Partial refresh looks fresh for 7 days; other refresh failures | yes |
| EXP-17 | minor | `src/ingest/pageviews.ts:39-40` | 429/5xx responses count as zero views | yes |
| EXP-18 | minor | `src/detector/suppress.ts:70` | Suppression penalty too small for years before 1928 | yes |
| EXP-19 | minor | `src/ingest/easy-win-lane.ts:78` | Identity-mismatch pages are re-selected forever | yes |
| EXP-20 | minor | `src/research/source-fetch.ts:76,92,459` | Valid pages dropped: omitted `<body>` tags, charset aliases | yes |
| EXP-21 | minor | `src/worksheet/stale-marker.ts:13` | Stale marker missing or on the wrong word | yes |
| EXP-22 | minor | `src/worksheet/disclosure.ts:16`, `WorksheetClient.tsx:22,64` | Edit summary wrong for lead claims and repeated URLs | lead yes; count static |

## Bugs

### EXP-1 — Safe-lane wikitext scan is superlinear on untrusted input
**Location:** `src/safelane/wikitext-signals.ts:32` (template regex), `:15` (comment strip), `:16` (nowiki strip)
**Severity:** critical · **Reproduced:** yes

**Evidence:** Constraining the first captured character fixed `{{{{` spam, but three other shapes remain:
- `{{` followed by spaces. A space is a legal first body character, so `\s*`, the lazy `{0,99}?` body and the
  second `\s*` all compete for the same run. Scan time: 2,002 bytes 415 ms; 4,002 bytes 1,594 ms.
- Repeated unclosed `<!--`. Each start scans to end of input. 160 KB took 2.6 s; 320 KB took 10.4 s.
- Repeated unclosed `<nowiki>`. 320 KB took 1.0 s; 640 KB took 3.9 s.

A full `lookupAndPersist` of an article containing `{{` + 6,000 spaces + `x` took 4,250 ms.

**Impact:** This breaks the SAFE-1 linear-time rule. Anyone can put a few KB in a Wikipedia page (a user sandbox is
enough, since lookup accepts any namespace) and POST its title to an anonymous endpoint. Doubling the spaces
roughly quadruples the CPU. Also, by inference (not run): if a page already in the easy-win lane is edited this way,
the lane's re-fetch would exhaust CPU before pruning the verdict, failing the lane for everyone until the edit is reverted.
**Fix direction:** replace the regexes with an `indexOf`-based scanner; test whitespace runs and unclosed openers.

### EXP-2 — Source fetch follows redirects that the design says to reject
**Location:** `src/research/source-fetch.ts:318`; wiring in `workers/research/index.ts` `makeDeps`
**Severity:** significant · **Reproduced:** yes, in workerd with the production lambda

**Evidence:** The research-engine design requires rejecting any 3xx. The request passes only `headers` and `signal`,
so `fetch` uses its default, `follow`, and the 3xx check never sees a redirect. Observed:
- `https://source.example/redir` → 302 → `http://169.254.169.254/latest/meta-data`: returned `ok:true` with the second host's body.
- `https://source.example/wiki` → 301 → `https://en.wikipedia.org/wiki/X`: returned `ok:true` with Wikipedia's text.

Existing tests hand the function a fake 3xx response, so they pass.

**Impact:** Only the first URL is checked for https, blocked hosts and circular sources. A redirecting URL can
therefore yield a verified evidence card backed by Wikipedia itself, and the card's URL is not the page that was
checked. The `global_fetch_strictly_public` flag is set, so I do not claim private-network access in production;
the application's own guard is nonetheless bypassed.
**Fix direction:** pass `redirect: "manual"`. workerd throws on `"error"`; with `"manual"` it returned status 302, so
the existing check then works. Expect more dropped sources, since ordinary canonicalization redirects will now fail.

### EXP-3 — Line-wrapped HTML source makes genuine quotes fail verification
**Location:** `src/research/source-fetch.ts:224`, with `src/research/normalize.ts` and `verbatim-check.ts`
**Severity:** significant · **Reproduced:** yes

**Evidence:** In HTML, a newline inside a paragraph renders as a space. The extractor passes text nodes through raw, and
`normalizeForVerbatim` turns every newline into a block boundary. For
`<p>The bridge was formally\n   opened to traffic in May 2021 …</p>`, the quote "The bridge was formally opened to
traffic in May 2021" returns `quote_not_found`. Copying the newline also fails, because quotes containing `\n` are rejected.

**Impact:** On any page with wrapped source, a quote crossing a wrap can never verify. The loss is recorded as
"Quote not found verbatim" in a write-once pack. The design's newline rule targets boundaries between
elements and does not discuss wraps inside a text node.
**Fix direction:** collapse whitespace in text nodes to a space in the extractor, except inside `<pre>`/`<textarea>`.
Leave `normalize.ts` alone, because `text/plain` needs its current behavior.

### EXP-4 — The daily quota is checked after the metered work is done
**Location:** `src/queue/research-jobs.ts:204` (research) and `:272` (count)
**Severity:** significant · **Reproduced:** yes

**Evidence:** The consumer runs the full LLM, search and fetch pipeline, then counts packs and discards the result if over
cap. Simulating one UTC day of the production cron (3 ticks, 50 seeds, cap 10, a stub reporting 8 searches per run)
gave **150 full runs and 1,200 searches, against 10 ledger rows recording 80 searches**.

**Impact:** The cap limits stored packs, not spend, and the ledger hides the difference. A user burst behaves the same way.
The config comment expects the first tick to use up the quota, but the remaining seeds and later ticks still run in full.
Runs that end in `provider_unavailable` are never metered either, and a claim that dead-letters has no pack, so it is re-seeded every tick.
**Fix direction:** also check the cap before `researchClaim`, keeping the commit-time check. The cron could also seed only the remaining allowance.

### EXP-5 — Nothing makes the "sequential" consumer sequential
**Location:** `workers/research/wrangler.jsonc:78` (also `:28`, `:56`); relied on at `src/queue/research-jobs.ts:272`
**Severity:** significant · **Reproduced:** the race yes; autoscaling is from Cloudflare documentation, not observed

**Evidence:** The code calls count-then-insert race-free because the consumer is sequential. `max_batch_size: 1` limits
messages per invocation, not simultaneous invocations. Cloudflare documents that leaving `max_concurrency` unset
lets a consumer scale to the platform maximum, and it is unset in every environment. Twenty overlapping
`handleResearchMessage` calls with a per-user cap of 10 committed **20 packs and 20 ledger rows**.

**Impact:** Under backlog, both caps can be exceeded, the per-host politeness guarantee (G14) is lost, and a
redelivered message can be researched twice.
**Fix direction:** set `max_concurrency: 1` in all three consumer blocks and pin it with a config test.

### EXP-6 — The cron seeder stops finding work after 150 packed candidates
**Location:** `src/queue/seed.ts:69-70`
**Severity:** significant · **Reproduced:** yes

**Evidence:** The query takes the first `limit × 3` = 150 rows in a fixed order and only then discards rows that already have
packs. With 200 eligible candidates and the first 150 packed, it returned **0 seeds** although 50 were unresearched.

**Impact:** Once the first 150 eligible rows are packed, scheduled research goes idle permanently unless those articles
change revision. At 10 packs a day that is about 15 days. The code comment says this multiplier is only safe
while no scheduled job drains and re-seeds the queue; the production cron does exactly that.
**Fix direction:** page through results until `limit` seeds are found, or store the claim key on candidates and exclude packed rows in SQL.

### EXP-7 — The kill-switch dead-letters paused work instead of holding it
**Location:** `workers/research/index.ts:101`; `max_retries: 3` with no `retry_delay` in `wrangler.jsonc`
**Severity:** significant · **Reproduced:** yes, running the bundled research worker in Miniflare

**Evidence:** The comment says retried messages are not lost and resume when the switch is turned off. Explicit retries
count toward `max_retries`. With the switch on and the production retry settings, a message reached the
dead-letter queue about **0.45 seconds** after being sent.

**Impact:** Pausing research during an incident moves the backlog to a queue that has no consumer in this repo. Users were told "queued".
**Fix direction:** pause delivery at the queue level and document that as the pause procedure, or re-enqueue with a delay. A longer `retry_delay` alone only postpones the loss.

### EXP-8 — Abbreviations are treated as sentences, so valid queries are dropped
**Location:** `src/research/pipeline.ts:70` (`echoesContextSentence`), also used by `workers-ai-provider.ts` before searching
**Severity:** significant · **Reproduced:** yes

**Evidence:** The passage is split after any `.`, `!` or `?` followed by whitespace, and a query containing any piece is
dropped. "… in 2019. U.S. Army officials plan to field …" produces the piece `U.S.`. The query
"U.S. Army FLRAA fielding status 2025" is then rejected as an echoed sentence. With three such queries, the pipeline
made **0 searches** and returned a terminal `no_proposals` result.

**Impact:** Any passage with a sentence starting "U.S. …" or "St. …" blocks every query using that term. When all
queries are lost, an empty pack is stored permanently and the worksheet reports no strong source although nothing was searched.
Military procurement, a launch topic, is full of "U.S. Army/Navy" sentences.
**Fix direction:** pass the detector's sentence list instead of re-splitting, or require a minimum word count per piece.

### EXP-9 — Every lookup re-issues candidate ids, and concurrent lookups duplicate candidates
**Location:** `src/db/articles.ts:83` (`insertCandidates`)
**Severity:** significant · **Reproduced:** yes

**Evidence:** Lookup deletes and re-inserts all candidates, even for an unchanged revision, and the ids autoincrement.
Looking up the same revision twice changed the id from 1 to 2, and id 1 no longer resolved. Two overlapping
lookups of a page with one candidate left **2 rows**, because both deletes ran before either insert.

**Impact:** Any visitor's lookup breaks existing `/worksheet/<id>` links for that article (404), and lane selections made
beforehand return `not_found` on enqueue. Duplicates persist until the next lookup.
**Fix direction:** skip the replacement when revision and detector version are unchanged; otherwise delete and insert in one `db.batch`.

### EXP-10 — The home-page lookup bypasses the anonymous rate limit
**Location:** `src/app/api/articles/lookup/route.ts` (called from `src/app/page.tsx:49`)
**Severity:** significant · **Reproduced:** static

**Evidence:** `/api/queue/capture` applies an origin check and a 10-per-minute per-IP limit before `lookupAndPersist`.
`/api/articles/lookup` calls the same function with neither. The throttle design covers only the capture route and does
not mention this one. `POST /api/easy-win` is also unthrottled and triggers up to 25 Wikimedia fetches per call.

**Impact:** The protection for Wikimedia access and D1 writes is avoided by using the other public URL. It also makes EXP-1 easy to repeat.
**Fix direction:** share one guard across every anonymous route that fetches from Wikimedia.

### EXP-11 — A connection dropped mid-download is reported as a successful fetch
**Location:** `src/research/source-fetch.ts:398`
**Severity:** significant · **Reproduced:** yes

**Evidence:** The read loop's `catch` sets `timedOut` only if the abort signal fired. Any other read error breaks out with no
flag set, and the partial bytes are processed as a complete page. A stream that errors after one chunk returned
`{ok:true, text:"First half of the page."}`. One that errors immediately returned `empty_after_extraction`, not `network_error`.

**Impact:** Quotes from the missing part are recorded as `quote_not_found`, blaming the model for a network fault, in a write-once pack.
**Fix direction:** return `network_error` for non-abort read failures.

### EXP-12 — Opening a second source can produce a mismatched citation
**Location:** `src/app/worksheet/components/WorksheetClient.tsx:25,60`; state in `SnippetAssembler.tsx:16-19`
**Severity:** significant · **Reproduced:** static (no DOM test library in the repo)

**Evidence:** The citation URL is the first opened card in **card order**, not the one opened first. The assembler has no
`key`, so its typed fields survive a URL change. Open card B, type B's title and publisher, then open card A: the URL
becomes A's while the title, publisher and date remain B's.

**Impact:** The copied `<ref>` cites one source's URL with another's metadata, ready to paste into Wikipedia. The editor also
cannot choose which opened source to cite.
**Fix direction:** let the user pick the source, and key the assembler by URL.

### EXP-13 — Failed source fetches disappear, and an outage becomes a permanent "no evidence" result
**Location:** `src/research/workers-ai-provider.ts:167`
**Severity:** significant · **Reproduced:** yes

**Evidence:** Pages that fail to fetch before triage are skipped without a record. With every fetch returning `timeout`, the
pipeline returned `status:"no_proposals"` with `dispositions: []`.

**Impact:** Two problems. The transparency page says it shows everything searched, selected and dropped, and guardrail G7
requires the full retrieved set to be visible, but these URLs appear nowhere. And a transient network failure is
stored write-once, blocking real research for that claim and revision.
**Fix direction:** return fetch failures as dispositions, and treat "all candidates failed for transient reasons" as retryable.

### EXP-14 — A response with no body throws and retries the whole claim
**Location:** `src/research/source-fetch.ts:369`
**Severity:** minor · **Reproduced:** yes, in workerd

**Evidence:** `response.body.getReader()` is outside any `try`. A 204 with `content-type: text/html` threw
`TypeError: Cannot read properties of null`; the function is otherwise written to return typed failures.
**Impact:** One such URL fails the entire message, repeating the LLM and search spend on each retry and possibly dead-lettering the claim.
**Fix direction:** treat a null body as `empty_after_extraction`.

### EXP-15 — Quote length is capped on normalized text but re-checked on raw text
**Location:** write: `src/research/verbatim-check.ts:29`; read: `src/db/research-packs.ts:121`
**Severity:** minor · **Reproduced:** yes

**Evidence:** The card stores the model's raw quote. A quote with doubled spaces (352 raw code points, under 300 normalized)
verified and committed, then read back as `pack_unreadable`.
**Impact:** The whole pack, including its good cards, is permanently unreadable. Rare, since it needs a near-limit quote with extra whitespace or invisible characters.
**Fix direction:** measure the normalized length in both places.

### EXP-16 — Seed-list refresh failures leave bad or unavailable lists
**Location:** `src/ingest/seed-topics.ts:60,99`; `src/db/seed-lists.ts` `replaceSeedListEntries`
**Severity:** minor · **Reproduced:** yes

**Evidence:** Three cases:
- The header, with a fresh timestamp, is written before the entries. After a failure on the third insert, the list was still served 6 days later claiming 5 entries with only 2 present.
- Two simultaneous refreshes: one failed with a `UNIQUE constraint` error, which the route returns as 503.
- With an 8-day-old stored list and Wikimedia lagging, the refresh error propagates, so users get 503 instead of the older list.

**Fix direction:** write header and entries in one `db.batch`, and fall back to the stored list if a refresh fails.

### EXP-17 — Pageview errors are counted as zero views
**Location:** `src/ingest/pageviews.ts:39-40`
**Severity:** minor · **Reproduced:** yes

**Evidence:** Only 404 is handled. A 429 with a JSON error body has no `items`, so the sum is 0.
**Impact:** If Wikimedia throttles the sequential loop (up to 200 titles), popular articles rank last and the bad ranking is kept for 7 days.
**Fix direction:** throw on other non-2xx statuses.

### EXP-18 — Suppression does not suppress claims about years before 1928
**Location:** `src/detector/suppress.ts:70`
**Severity:** minor · **Reproduced:** yes

**Evidence:** The penalty is a fixed 100, while temporal risk grows by one per year. In 2026, "In 1914, the company announced
plans to build a second line." scores 112 + 2 − 100 = 14 and is **flagged**. The same sentence with 1940 is suppressed.
The comment says a fired rule must drop even old claims.
**Impact:** Plain historical narration enters the queue in articles covering roughly 1900–1927, and the affected range grows each year.
**Fix direction:** make a fired rule a veto (total = 0).

### EXP-19 — Pages whose title now resolves elsewhere are re-checked on every lane read
**Location:** `src/ingest/easy-win-lane.ts:78`
**Severity:** minor · **Reproduced:** yes

**Evidence:** The identity-mismatch branch returns before the verdict is pruned. A second lane read selected and re-fetched the
same page, although a later comment says every exclusion case is already reconciled.
**Impact:** Each such page permanently uses one of the 25 lane slots and adds an audit row per read.
**Fix direction:** delete the stored verdict in that branch.

### EXP-20 — Some valid pages are rejected during extraction
**Location:** `src/research/source-fetch.ts:76,92,459`
**Severity:** minor · **Reproduced:** yes

**Evidence:**
- HTML that legally omits `</head>` and `<body>` is treated as all head: `empty_after_extraction`.
- `normalizeCharset` rewrites `_` to `-`, which breaks the valid label `ks_c_5601-1987`: `decode_error`.
- Header `ISO-8859-1` with meta `windows-1252` is called a conflict, though `TextDecoder` treats both labels as the same encoding.

**Fix direction:** end head-skipping at the first non-head element, and compare `new TextDecoder(label).encoding` values.

### EXP-21 — The stale marker is missing or on the wrong word
**Location:** `src/worksheet/stale-marker.ts:13`
**Severity:** minor · **Reproduced:** yes

**Evidence:** Detection is case-insensitive and matches whole words; display uses a plain `indexOf` of the lowercase marker.
"Expected to open in 2020, …" gets no underline. In "Will Smith's Goodwill Bridge will open", the underline lands inside "Goodwill".
**Fix direction:** use the detector's word-boundary, case-insensitive match.

### EXP-22 — The generated edit summary can be wrong
**Location:** `src/worksheet/disclosure.ts:16`; `WorksheetClient.tsx:22,64`
**Severity:** minor · **Reproduced:** lead section yes; count static

**Evidence:** Lead-section claims have an empty heading, giving "Updated ; added 1 reference." If two cards quote the same URL
(the per-host cap allows two), opening that URL once counts both, giving "added 2 references" for one `<ref>`. Those cards also share a React key.
**Fix direction:** substitute "the lead" for an empty heading, and count distinct cited URLs.

## Design Concerns

- **Write-once packs make temporary faults permanent.** EXP-3, 8, 11 and 13 each end in a stored "no evidence" result.
  Fixing the code will not repair packs already written, so consider purging `no_proposals` and all-dropped packs after the
  fixes. An audit-log note of the purge would keep the trail honest.
- **Fix order matters.** EXP-2 will increase dropped sources, so EXP-13 should land with it to keep those drops visible.
- **Comments assert guarantees the configuration does not provide** (sequential consumer, kill-switch pause, seeder
  precondition). Config tests would hold these better than comments.
- **Network errors reaching Wikimedia fail the whole lane.** A rejected `fetch` is not mapped to `WikimediaUnavailableError`, so one
  connection failure returns 500 for all pages. A test pins the rethrow, so this is a decision to revisit, not a listed bug.
- **Other-language URLs resolve on English Wikipedia.** A `de.wikipedia.org` link is accepted and its title looked up on
  enwiki, which may be a different article. This is also pinned by a test.
- **Batch size is measured in UTF-16 units, not bytes** (`enqueueResearchBatch`). This only matters for large non-ASCII messages.

## Suggested testing-pitfalls additions

Not applied, because this run was limited to writing this report:
- Test redirect handling through the runtime's real `fetch`; a fake 3xx response cannot show that the option is missing.
- For every regex over untrusted text, test whitespace runs and unclosed openers as well as delimiter spam.
- For quota tests, assert how many times the metered call ran, not only how many rows were stored.
