-- Member-owned records reference members so departure cleanup can cascade.
CREATE TABLE IF NOT EXISTS aar_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submitter_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  game_mode TEXT NOT NULL,
  operation_name TEXT,
  difficulty TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  points_per_participant REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  review_message_id TEXT,
  evidence_thread_id TEXT,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  reviewer_id TEXT,
  rejection_reason TEXT
);

CREATE TABLE IF NOT EXISTS aar_participants (
  report_id INTEGER NOT NULL REFERENCES aar_reports(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  is_submitter INTEGER NOT NULL DEFAULT 0 CHECK (is_submitter IN (0, 1)),
  PRIMARY KEY (report_id, user_id)
);

CREATE TABLE IF NOT EXISTS aar_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id INTEGER NOT NULL REFERENCES aar_reports(id) ON DELETE CASCADE,
  attachment_id TEXT,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  content_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS aar_point_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  points REAL NOT NULL,
  reason TEXT,
  actor_user_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(user_id, source_type, source_id)
);

CREATE INDEX IF NOT EXISTS idx_aar_ledger_user
  ON aar_point_ledger(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_aar_reports_status
  ON aar_reports(status, submitted_at);

CREATE TABLE IF NOT EXISTS hunt_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  challenge_key TEXT NOT NULL,
  submitter_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  completers_json TEXT NOT NULL,
  participants_json TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  points_per_participant REAL NOT NULL DEFAULT 0,
  reward_role_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'flagged')),
  review_message_id TEXT,
  evidence_thread_id TEXT,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  reviewer_id TEXT,
  safety_flag TEXT
);

CREATE TABLE IF NOT EXISTS hunt_participants (
  submission_id INTEGER NOT NULL REFERENCES hunt_submissions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  is_completer INTEGER NOT NULL DEFAULT 0 CHECK (is_completer IN (0, 1)),
  PRIMARY KEY (submission_id, user_id)
);

CREATE TABLE IF NOT EXISTS hunt_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES hunt_submissions(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  content_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS hunt_reward_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES hunt_submissions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  role_id TEXT NOT NULL,
  granted_at TEXT,
  grant_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (grant_status IN ('pending', 'granted', 'conflict', 'failed')),
  UNIQUE(submission_id, user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_hunt_status
  ON hunt_submissions(status, submitted_at);
CREATE INDEX IF NOT EXISTS idx_hunt_challenge
  ON hunt_submissions(challenge_key, submitted_at);

CREATE TABLE IF NOT EXISTS trial_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trial_system TEXT NOT NULL
    CHECK (trial_system IN ('neophyte', 'advanced', 'officer')),
  trial_key TEXT NOT NULL,
  submitter_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  completers_json TEXT NOT NULL,
  participants_json TEXT NOT NULL DEFAULT '[]',
  details_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  review_message_id TEXT,
  evidence_thread_id TEXT,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  reviewer_id TEXT,
  rejection_reason TEXT
);

CREATE TABLE IF NOT EXISTS trial_progress (
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  trial_system TEXT NOT NULL,
  trial_key TEXT NOT NULL,
  submission_id INTEGER NOT NULL REFERENCES trial_submissions(id) ON DELETE CASCADE,
  approved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, trial_system, trial_key)
);

CREATE TABLE IF NOT EXISTS trial_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES trial_submissions(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  content_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS promotion_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  previous_rank_key TEXT NOT NULL,
  new_rank_key TEXT NOT NULL,
  actor_user_id TEXT,
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS honors (
  honor_key TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  display_order INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS honor_awards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  honor_key TEXT NOT NULL REFERENCES honors(honor_key),
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  awarded_by TEXT,
  awarded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_by TEXT,
  revoked_at TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_honor_active_unique
  ON honor_awards(honor_key, user_id) WHERE active = 1;

CREATE TABLE IF NOT EXISTS honor_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS double_aar_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_by TEXT NOT NULL,
  started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  ended_at TEXT,
  ended_by TEXT,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'ended', 'expired'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_double_aar_single_active
  ON double_aar_events(status) WHERE status = 'active';

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  actor_user_id TEXT,
  actor_tag TEXT,
  command_name TEXT,
  target_user_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  denial_reason TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_audit_created
  ON audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_actor
  ON audit_log(actor_user_id, created_at);
