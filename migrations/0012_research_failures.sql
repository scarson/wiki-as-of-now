-- Research runs that ended without a pack, counted per claim, revision and UTC day. Mutable bookkeeping, not an
-- audit record: it bounds what failed runs may spend in a day and keeps a claim that never succeeds from holding
-- up the ones behind it. The raw claim columns let the seeder join it to stale_candidates, as research_packs does.
CREATE TABLE research_failures (
  claim_key          TEXT    NOT NULL,   -- same identity as research_packs.claim_key
  source_revision_id INTEGER NOT NULL,
  utc_day            TEXT    NOT NULL,   -- YYYY-MM-DD
  page_id            INTEGER NOT NULL,   -- no foreign key: a run can fail because the page row is missing
  section_heading    TEXT    NOT NULL,
  sentence_text      TEXT    NOT NULL,
  year               INTEGER NOT NULL,
  attempts           INTEGER NOT NULL,
  PRIMARY KEY (claim_key, source_revision_id, utc_day)
) WITHOUT ROWID;
CREATE INDEX research_failures_day ON research_failures (utc_day);
