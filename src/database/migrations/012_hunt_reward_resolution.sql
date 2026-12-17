ALTER TABLE hunt_reward_grants RENAME TO hunt_reward_grants_old;

CREATE TABLE hunt_reward_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  role_id TEXT NOT NULL,
  granted_at TEXT,
  grant_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (grant_status IN ('pending', 'granted', 'conflict', 'failed', 'revoked')),
  UNIQUE(submission_id, user_id, role_id)
);

INSERT INTO hunt_reward_grants
  (id, submission_id, user_id, role_id, granted_at, grant_status)
SELECT id, submission_id, user_id, role_id, granted_at, grant_status
FROM hunt_reward_grants_old;

DROP TABLE hunt_reward_grants_old;

CREATE INDEX IF NOT EXISTS idx_hunt_reward_grants_user_role
  ON hunt_reward_grants(user_id, role_id, grant_status);
