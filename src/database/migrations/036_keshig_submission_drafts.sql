CREATE TABLE IF NOT EXISTS keshig_submission_drafts (
  draft_token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  trial_key TEXT NOT NULL CHECK (trial_key IN ('ebon_keshig', 'golden_keshig')),
  completers_json TEXT NOT NULL,
  brotherhood_members_json TEXT NOT NULL DEFAULT '[]',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_keshig_submission_drafts_expiry
  ON keshig_submission_drafts(expires_at);
