CREATE TABLE IF NOT EXISTS rank_role_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  rank_key TEXT NOT NULL,
  role_id TEXT NOT NULL,
  grant_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (grant_status IN ('pending', 'granted', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, rank_key)
);

CREATE INDEX IF NOT EXISTS idx_rank_role_pending
  ON rank_role_grants(grant_status, created_at);
