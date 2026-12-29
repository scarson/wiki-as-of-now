-- Research runs without a pack, one row each. A run is recorded before it spends anything and removed when its
-- pack is stored, so a run that fails or is cut off midway stays counted. Mutable bookkeeping, not an audit
-- record: it bounds what failed runs may spend in a day, per user and in total, and keeps a claim that never
-- succeeds from holding up the ones behind it. The raw claim columns let the seeder join it to stale_candidates,
-- as research_packs does.
CREATE TABLE research_failures (
  id                 INTEGER PRIMARY KEY,
  claim_key          TEXT    NOT NULL,   -- same identity as research_packs.claim_key
  source_revision_id INTEGER NOT NULL,
  utc_day            TEXT    NOT NULL,   -- YYYY-MM-DD
  user_id            TEXT,               -- who the run is charged to; no foreign key: a run can precede the user row. NULL = detached by account deletion
  page_id            INTEGER NOT NULL,   -- no foreign key: a run can fail because the page row is missing
  section_heading    TEXT    NOT NULL,
  sentence_text      TEXT    NOT NULL,
  year               INTEGER NOT NULL
);
CREATE INDEX research_failures_day_user ON research_failures (utc_day, user_id);
CREATE INDEX research_failures_page ON research_failures (page_id, source_revision_id);
