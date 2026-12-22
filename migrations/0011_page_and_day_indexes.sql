-- Secondary indexes for the two lookups that filter by a non-key column on a request path.
-- Every read and every replace of a page's candidates filters by page_id, which is not the table's key.
CREATE INDEX stale_candidates_page_id ON stale_candidates (page_id);
-- The daily-cap counts filter by the UTC day of evaluated_at, then optionally by user. The expression must stay
-- identical to the one in src/db/quota-ledger.ts: SQLite only uses an expression index for the same expression.
CREATE INDEX quota_ledger_day_user ON quota_ledger (substr(evaluated_at, 1, 10), user_id);
