CREATE TABLE IF NOT EXISTS promotion_eligibility (
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  rank_key TEXT NOT NULL,
  qualifying_report_id INTEGER NOT NULL REFERENCES aar_reports(id) ON DELETE CASCADE,
  eligible_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, rank_key)
);

CREATE INDEX IF NOT EXISTS idx_promotion_eligibility_report
  ON promotion_eligibility(qualifying_report_id);

CREATE TABLE IF NOT EXISTS promotion_decrees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  promotion_id INTEGER NOT NULL UNIQUE
    REFERENCES promotion_history(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  rank_key TEXT NOT NULL,
  rank_name TEXT NOT NULL,
  affiliation_key TEXT NOT NULL,
  affiliation_name TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  actor_rank_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_template'
    CHECK (status IN ('pending_template', 'pending_publish', 'published', 'failed')),
  message_id TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_promotion_decrees_status
  ON promotion_decrees(status, created_at);
