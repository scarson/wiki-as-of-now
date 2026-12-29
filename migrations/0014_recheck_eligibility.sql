-- ABOUTME: Schedule live revalidation of listed articles under the timestamp and wikitext checks.
-- ABOUTME: A pending check cannot authorize research. Only the lane or a capture can grant approval.
INSERT INTO eligibility_verdicts (page_id, revision_id, gate_version, eligibility, reasons_json, evaluated_at)
SELECT v.page_id, v.revision_id, '1.1.0', 'human_only', '["metadata_unavailable"]', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM eligibility_verdicts v
JOIN articles a ON a.page_id = v.page_id AND a.revision_id = v.revision_id
WHERE v.gate_version = '1.0.0'
  AND (v.eligibility = 'easy_win' OR v.reasons_json = '["metadata_unavailable"]')
ON CONFLICT (page_id, revision_id, gate_version) DO NOTHING;
