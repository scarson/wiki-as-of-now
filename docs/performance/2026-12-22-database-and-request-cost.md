# Database access and per-request cost, 2026-12-22

D1 bills by rows read and rows written, so a query that filters on an unindexed column is charged for the whole table. Two tables on request paths had that problem. Migration `0011_page_and_day_indexes.sql` fixes both.

| Operation | Rows read before | Rows read after | Rows written before → after |
|---|---:|---:|---|
| Capture or look up one article (3 claims) | 34,028 | 25 | 12 → 15 |
| Open an article page | 8,507 | 5 | 0 |
| Load the easy-win lane (25 pages) | 251,729 | 28,187 | 75 → 75 |
| Enqueue 50 claims for research | 300,250 | 2,700 | 0 |
| Process one research message | 12,006 | 104 | 6 → 7 |
| One seeder selection (limit 10) | 32,062 | 3,537 | 0 |

These figures come from a synthetic local database, not from production. With four times the data, every "before" figure grew about fourfold. After the migration, the capture, article page, enqueue and message figures did not change. The lane and the seeder still grow (112,181 and 12,522 rows); see "Left alone".

## Method

- **Inventory:** every `prepare(` call in `src/`, `workers/` and `scripts/`. `workers/research/index.ts` has no SQL of its own; it calls `src/`.
- **Plans:** `EXPLAIN QUERY PLAN` in better-sqlite3 (SQLite 3.53.1), on a database built from the migrations.
- **Rows read and written:** the `meta.rows_read` and `meta.rows_written` values that local D1 (Miniflare, running workerd) returned for the same statements. The real functions were called, with Wikimedia, the queue and the research provider faked.
- **Before and after:** the same script, with and without migration 0011. The script was throwaway and is not in the repository; the lasting check is `test/db/query-plans.test.ts`.
- **Statistics:** plans were also compared after `ANALYZE`, because planner statistics can change them.

Rows in the test database, chosen for this audit:

| Table | Rows | Shape |
|---|---:|---|
| `articles` | 5,000 | |
| `stale_candidates` | 8,500 | 1.7 per article, the average over the 136 saved articles in `test/fixtures` |
| `eligibility_verdicts` | 10,000 | current and one older revision per article; 30% easy win, 10% metadata unavailable |
| `research_packs` | 3,000 | |
| `quota_ledger` | 3,000 | 50 per day, the default global cap |
| `audit_log` | 50,000 | |
| `users` | 200 | |
| `seed_list_entries` | 150 | one topic |

The verdict percentages and table sizes are assumptions. They affect the absolute numbers, not which queries scan.

## Queries

"Grows" means that rows read rise with stored data. `SEARCH` jumps to matching rows; `SCAN` reads all of them.

### Changed by migration 0011

| Query | Runs | Before | After | Rows read |
|---|---|---|---|---|
| `getCandidatesByPageId` | article page, candidates API, once per capture, once per lane page | `SCAN stale_candidates` | `SEARCH … USING INDEX stale_candidates_page_id` | 8,502 → 5 |
| `insertCandidates`: read stored ids | every capture | `SEARCH … PRIMARY KEY (rowid<?)`, in effect a full scan | `SEARCH … stale_candidates_page_id (page_id=? AND rowid<?)` | 8,500 → 3 |
| `insertCandidates`: mark rows, then delete unmatched | every capture | two `SCAN stale_candidates` | two `SEARCH … stale_candidates_page_id` | about 17,000 → under 20 |
| `countPacksForUserOnDay` | each enqueued claim, twice per research message, each seeder run | `SCAN quota_ledger` | `SEARCH … COVERING INDEX quota_ledger_day_user (<expr>=? AND user_id=?)` | 3,000 → that user's packs that day |
| `countPacksGlobalOnDay` | same | `SCAN quota_ledger` | `SEARCH … COVERING INDEX quota_ledger_day_user (<expr>=?)` | 3,000 → 51 |
| `selectEasyWinPageIds` | each lane load | `SCAN a`, plus a temporary index built over all candidates | `SCAN v`, candidate check from `stale_candidates_page_id` | 20,000 → 16,000, grows |
| `selectIndeterminatePageIds` | each lane load | same | same | 19,000 → 12,000, grows |
| `selectResearchSeeds` | production cron, every 8 hours | `SCAN c`, then a sort of every match | reads candidates in page order and stops at the limit | 32,046 → 3,533, grows |

### Already indexed, unchanged

| Query | Plan | Rows read |
|---|---|---|
| `getArticleByPageId`, the lane's stored-revision read, `getVerdict`, `getUserById` | primary key | 1 |
| `getCandidateById` (joins the article title) | two primary keys | 2 |
| `loadWorksheetView` (candidate, article, pack) | primary keys | 3 |
| `getSurfaceablePack`, the revision-drift probe, `getPack`, `packExists` | primary key or its first column | 0 to 2 |
| `getUserByIdentity` (no caller in `src/`) | `users_identity_unique` | 1 |
| `getSeedListWithEntries` | primary key | 1, plus one per entry |
| `MAX(id)` in `insertCandidates` | last row of the table | 1 |
| Upserts and inserts on articles, verdicts, users, packs, ledger, seed lists; `deleteVerdict`; `deletePack` | primary key | 0 to 2 |
| Audit-log inserts | append | 0 to 2 |

### Still scanning

| Query | Runs | Why it stays |
|---|---|---|
| Account deletion: detach ledger rows, then the foreign-key action on `users` | once per deleted account | 9,020 rows, grows. Too rare to justify another index written with every pack |
| `readAuditTrail`, `makeAuditLog().read`, `summarizeFeedback` | no caller in `src/` or `workers/` | They read all 50,000 rows. Add a limit or an index before giving one a route |
| `purgeStubPacks` | one-off script | Filters packs by model version, twice |

## What was fixed

Migration 0011 only creates indexes.

- **`stale_candidates_page_id`** on `(page_id)`. Costs one extra row written per claim added or removed. Updating a claim that stays does not touch it. The score sort in `getCandidatesByPageId` is still done in memory; the most claims in any saved article is 12.
- **`quota_ledger_day_user`** on `(substr(evaluated_at, 1, 10), user_id)`. One index serves both counts, with no query change. Costs one extra row written per research pack. SQLite uses it only while the query keeps the identical expression, which the plan test guards.

Both kept the same role with and without `ANALYZE`. `test/db/query-plans.test.ts` runs each function named above and fails if the plan loses its index. All seven tests failed before the migration.

## Indexes tried and rejected

| Index | Helps | Harms |
|---|---|---|
| `research_packs (page_id, source_revision_id)` | seeder: 3,533 → 562 rows | After `ANALYZE` the planner switched to a plan that reads 22,297. Also one more write per pack |
| `eligibility_verdicts (gate_version, eligibility)`, tried with the one above | lane queries: 28,000 → 18,001 rows in total | Seeder rose to 15,298. Each verdict update wrote two rows instead of one, and a lane load updates up to 25 |

The pack index is worth another look if packs grow much faster than assumed: the seeder reads every pack on each run.

## D1 limits

From the Cloudflare D1 and Workers documentation, read through Context7 on 2026-12-22.

| Limit | Value | This application |
|---|---|---|
| Bound parameters per query | 100 | 17 at most (`insertCandidates`) |
| Queries per invocation | 50 on Workers Free, 1,000 on Paid; one `batch()` counts as one | See below |
| Row or string size | 2 MB | Largest candidate text in the saved articles is about 2 KB |
| Statement length | 100 KB, applied to each statement in a batch | All statements are short and fixed |
| External requests per invocation | 50 on Free, 10,000 by default on Paid | See below |

Queries per operation, from the benchmark: capture 8, article page 3, worksheet 4, one research message 6, seeder run 13 including its two quota counts (at most 33 at the default per-user cap of 10), **lane load 102**, **enqueue of 50 claims 200**.

The two bold figures fit the Paid limit and exceed the Free one. So does a seed-list refresh, which can make up to 202 external requests (two category lists, then one pageview call for each of up to 200 members). The repository does not say which plan is in use.

**Stored size.** A research pack holds at most 5 cards or dropped proposals, 8 queries of 256 characters, and quotes and context of up to 780 characters per card. URL length and claim text have no cap in the code. Neither came near the row limit in the saved articles, but nothing enforces it.

## Left alone

No N+1 was changed. In `src/db` there is none. The one in `src/ingest`, the lane, could not be changed with a provably identical result.

1. **Lane loop, 4 queries per page** (`src/ingest/easy-win-lane.ts`). Reading all stored revisions up front would save 25 queries, but a capture that lands during the slow Wikimedia fetches would then be judged against an old revision. Batching each verdict write with its audit row would save another 25, but a failed audit write would then undo the verdict. Both are reasonable; both change behavior.
2. **Two lane queries that differ only in the verdict they match.** Together they read 28,000 rows and return every matching page id, though a load uses 25. They could become one query. This is now the largest remaining read cost.
3. **Batch enqueue repeats the same two quota counts for each claim** (`src/queue/enqueue-candidates.ts`). Enqueuing writes no ledger row, so 50 claims normally get 50 identical answers. One check per batch would save 98 queries. It sits inside the enqueue gate, so it needs the owner's review. The repeat inside a research message is deliberate: the second count is the authoritative cap.
4. **The seeder checks each selected claim with its own `packExists` query** (`src/queue/seed.ts`). It is bounded and runs three times a day.
5. **Pack API reads the article row twice** (`src/app/api/research/[candidateId]/pack/route.ts`): once in the candidate join and once alone. No page in `src/app` calls this route.
6. **Article page waits for its candidates, then its verdict** (`src/app/articles/[id]/page.tsx`). They are independent and could run together. That saves waiting time, not rows.
7. **Capture makes 8 calls one after another** (`src/ingest/lookup.ts`). Its two audit rows and the verdict could share a batch, with the same failure trade-off as item 1.
8. **`getCandidatesByPageId` has no `LIMIT`** and returns `surrounding_text`, which the article page and lane do not show. Harmless at 12 claims.
9. **The audit log grows by design.** A lane load adds 25 rows and a capture adds 2. The largest rows seen held under 300 bytes of text. Nothing on a request path reads the log, so its size costs storage only.

## Not measured

- Production traffic, table sizes, bills and D1 latency. No deployed database was queried.
- How long the migration takes on the deployed databases. Building an index reads the whole table and writes one entry per row.
- Whether the deployed planner picks the same plans. Local D1 matched better-sqlite3 in rows read, but production may run another SQLite version or hold statistics.
- Whether to run `PRAGMA optimize` after the migration, as Cloudflare recommends. With statistics, the two lane queries fell from 28,000 rows to 22,000 and the seeder stayed near 3,400. It is a command against the live database, so it is the owner's decision.
- Worker CPU time, including the detector and article parsing, and page weight.
