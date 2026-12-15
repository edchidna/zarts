CREATE TABLE promotion_eligibility_without_announcement_tracking (
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  rank_key TEXT NOT NULL,
  qualifying_report_id INTEGER NOT NULL REFERENCES aar_reports(id) ON DELETE CASCADE,
  eligible_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, rank_key)
);

INSERT INTO promotion_eligibility_without_announcement_tracking
  (user_id, rank_key, qualifying_report_id, eligible_at)
SELECT user_id, rank_key, qualifying_report_id, eligible_at
FROM promotion_eligibility;

DROP TABLE promotion_eligibility;

ALTER TABLE promotion_eligibility_without_announcement_tracking
  RENAME TO promotion_eligibility;

CREATE INDEX IF NOT EXISTS idx_promotion_eligibility_report
  ON promotion_eligibility(qualifying_report_id);
