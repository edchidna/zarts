ALTER TABLE members ADD COLUMN officer_rank_key TEXT;

CREATE TABLE IF NOT EXISTS trial_submission_members (
  submission_id INTEGER NOT NULL REFERENCES trial_submissions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  is_completer INTEGER NOT NULL DEFAULT 0 CHECK (is_completer IN (0, 1)),
  is_submitter INTEGER NOT NULL DEFAULT 0 CHECK (is_submitter IN (0, 1)),
  PRIMARY KEY (submission_id, user_id)
);

CREATE TABLE IF NOT EXISTS role_reconciliation_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  role_id TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK (action_type IN ('add', 'remove')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, role_id, action_type, reason)
);

CREATE INDEX IF NOT EXISTS idx_role_actions_pending
  ON role_reconciliation_actions(status, created_at);

CREATE TABLE IF NOT EXISTS neophyte_graduations (
  user_id TEXT PRIMARY KEY REFERENCES members(user_id) ON DELETE CASCADE,
  third_trial_submission_id INTEGER NOT NULL REFERENCES trial_submissions(id),
  approving_officer_id TEXT NOT NULL,
  graduated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decree_status TEXT NOT NULL DEFAULT 'pending_template'
    CHECK (decree_status IN ('pending_template', 'pending_publish', 'published', 'failed')),
  decree_message_id TEXT,
  last_error TEXT
);
