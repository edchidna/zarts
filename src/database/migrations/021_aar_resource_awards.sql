CREATE TABLE IF NOT EXISTS aar_resource_awards (
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  report_id INTEGER NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  awarded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, report_id)
);

INSERT OR IGNORE INTO aar_resource_awards
  (user_id, report_id, details_json)
SELECT p.user_id, r.id, r.details_json
FROM aar_reports r
INNER JOIN aar_participants p ON p.report_id = r.id
WHERE r.status = 'approved'
ORDER BY r.id ASC;

CREATE INDEX IF NOT EXISTS idx_aar_resource_awards_user
  ON aar_resource_awards(user_id);
