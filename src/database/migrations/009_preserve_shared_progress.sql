-- A submitter's departure must not erase another member's earned Trial progress
-- or a different completer's Hunt reward entitlement.
ALTER TABLE trial_progress RENAME TO trial_progress_old;

CREATE TABLE trial_progress (
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  trial_system TEXT NOT NULL,
  trial_key TEXT NOT NULL,
  submission_id INTEGER NOT NULL,
  approved_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, trial_system, trial_key)
);

INSERT INTO trial_progress
  (user_id, trial_system, trial_key, submission_id, approved_at)
SELECT user_id, trial_system, trial_key, submission_id, approved_at
FROM trial_progress_old;

DROP TABLE trial_progress_old;

ALTER TABLE hunt_reward_grants RENAME TO hunt_reward_grants_old;

CREATE TABLE hunt_reward_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  role_id TEXT NOT NULL,
  granted_at TEXT,
  grant_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (grant_status IN ('pending', 'granted', 'conflict', 'failed')),
  UNIQUE(submission_id, user_id, role_id)
);

INSERT INTO hunt_reward_grants
  (id, submission_id, user_id, role_id, granted_at, grant_status)
SELECT id, submission_id, user_id, role_id, granted_at, grant_status
FROM hunt_reward_grants_old;

DROP TABLE hunt_reward_grants_old;

ALTER TABLE neophyte_graduations RENAME TO neophyte_graduations_old;

CREATE TABLE neophyte_graduations (
  user_id TEXT PRIMARY KEY REFERENCES members(user_id) ON DELETE CASCADE,
  third_trial_submission_id INTEGER NOT NULL,
  approving_officer_id TEXT NOT NULL,
  graduated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decree_status TEXT NOT NULL DEFAULT 'pending_template'
    CHECK (decree_status IN ('pending_template', 'pending_publish', 'published', 'failed')),
  decree_message_id TEXT,
  last_error TEXT
);

INSERT INTO neophyte_graduations
  (user_id, third_trial_submission_id, approving_officer_id,
   graduated_at, decree_status, decree_message_id, last_error)
SELECT user_id, third_trial_submission_id, approving_officer_id,
       graduated_at, decree_status, decree_message_id, last_error
FROM neophyte_graduations_old;

DROP TABLE neophyte_graduations_old;

CREATE INDEX IF NOT EXISTS idx_hunt_reward_grants_user_role
  ON hunt_reward_grants(user_id, role_id, grant_status);
