-- Keshig Trials use repeatable per-member progression, separate from one-time Trials.
CREATE TABLE IF NOT EXISTS keshig_submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trial_key TEXT NOT NULL CHECK (trial_key IN ('ebon_keshig', 'golden_keshig')),
  submitter_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  details_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  review_message_id TEXT UNIQUE,
  submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at TEXT,
  reviewer_id TEXT
);

CREATE TABLE IF NOT EXISTS keshig_submission_members (
  submission_id INTEGER NOT NULL REFERENCES keshig_submissions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  is_participant INTEGER NOT NULL DEFAULT 0 CHECK (is_participant IN (0, 1)),
  is_completer INTEGER NOT NULL DEFAULT 0 CHECK (is_completer IN (0, 1)),
  is_submitter INTEGER NOT NULL DEFAULT 0 CHECK (is_submitter IN (0, 1)),
  PRIMARY KEY (submission_id, user_id),
  CHECK (is_completer = 0 OR is_participant = 1)
);

CREATE TABLE IF NOT EXISTS keshig_evidence (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES keshig_submissions(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  attachment_id TEXT,
  content_type TEXT,
  file_size INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS keshig_ebon_progress (
  user_id TEXT PRIMARY KEY REFERENCES members(user_id) ON DELETE CASCADE,
  victories INTEGER NOT NULL DEFAULT 0 CHECK (victories BETWEEN 0 AND 5),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS keshig_golden_progress (
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  map_name TEXT NOT NULL,
  submission_id INTEGER NOT NULL REFERENCES keshig_submissions(id) ON DELETE CASCADE,
  completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, map_name)
);

CREATE TABLE IF NOT EXISTS keshig_progress_awards (
  submission_id INTEGER NOT NULL REFERENCES keshig_submissions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  progress_type TEXT NOT NULL CHECK (progress_type IN ('ebon_victory', 'golden_map')),
  map_name TEXT,
  awarded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (submission_id, user_id, progress_type)
);

CREATE INDEX IF NOT EXISTS idx_keshig_submission_status
  ON keshig_submissions(status, submitted_at);

CREATE INDEX IF NOT EXISTS idx_keshig_submission_members_completers
  ON keshig_submission_members(submission_id, is_completer);

CREATE TABLE IF NOT EXISTS keshig_pending_completers (
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  trial_key TEXT NOT NULL CHECK (trial_key IN ('ebon_keshig', 'golden_keshig')),
  map_name TEXT NOT NULL DEFAULT '',
  submission_id INTEGER NOT NULL REFERENCES keshig_submissions(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, trial_key, map_name),
  UNIQUE (submission_id, user_id)
);
