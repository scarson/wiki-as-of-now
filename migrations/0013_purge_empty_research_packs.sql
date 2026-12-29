-- Removes every research pack that holds no evidence. The pipeline stored such a pack when it had read nothing,
-- lost the connection or failed to match a wrapped quote, and did not record which, so these cannot be told apart
-- from genuine "no evidence" results. Packs are write-once, so they would block real research for good; without
-- them the claims can be researched again. The research.completed audit rows stay, and the removal is audited.
INSERT INTO audit_log (ts, actor, event_type, payload_json)
  SELECT strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'system', 'research.empty_packs_purged', json_object('count', n)
  FROM (SELECT COUNT(*) AS n FROM research_packs WHERE cards_json = '[]') WHERE n > 0;
-- Today's metered runs lose their packs but still count against the daily budget for runs without a pack.
INSERT INTO research_failures (claim_key, source_revision_id, utc_day, user_id, page_id, section_heading, sentence_text, year)
  SELECT p.claim_key, p.source_revision_id, substr(q.evaluated_at, 1, 10), q.user_id, p.page_id, p.section_heading, p.sentence_text, p.year
  FROM quota_ledger q JOIN research_packs p USING (claim_key, source_revision_id)
  WHERE substr(q.evaluated_at, 1, 10) = date('now') AND p.cards_json = '[]';
-- The ledger is write-once under the same key: a row left behind would keep the claim's next pack from counting
-- against the daily caps.
DELETE FROM quota_ledger WHERE EXISTS (
  SELECT 1 FROM research_packs p
  WHERE p.claim_key = quota_ledger.claim_key AND p.source_revision_id = quota_ledger.source_revision_id AND p.cards_json = '[]'
);
DELETE FROM research_packs WHERE cards_json = '[]';
