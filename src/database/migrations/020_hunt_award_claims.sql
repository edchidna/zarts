CREATE TABLE IF NOT EXISTS hunt_point_awards (
  challenge_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  submission_id INTEGER NOT NULL,
  points_awarded REAL NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  awarded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(challenge_key, user_id)
);

CREATE TABLE IF NOT EXISTS hunt_reward_claims (
  challenge_key TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  submission_id INTEGER NOT NULL,
  role_id TEXT NOT NULL,
  claimed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(challenge_key, user_id)
);

INSERT OR IGNORE INTO hunt_point_awards
  (challenge_key, user_id, submission_id, points_awarded, details_json)
SELECT hs.challenge_key, hp.user_id, hs.id, hs.points_per_participant, hs.details_json
FROM hunt_submissions hs
INNER JOIN hunt_participants hp ON hp.submission_id = hs.id
WHERE hs.status = 'approved'
ORDER BY hs.id ASC;

INSERT OR IGNORE INTO hunt_reward_claims
  (challenge_key, user_id, submission_id, role_id)
SELECT hs.challenge_key, hp.user_id, hs.id, hs.reward_role_id
FROM hunt_submissions hs
INNER JOIN hunt_participants hp ON hp.submission_id = hs.id
WHERE hs.status = 'approved'
  AND hp.is_completer = 1
  AND hs.reward_role_id IS NOT NULL
ORDER BY hs.id ASC;

CREATE INDEX IF NOT EXISTS idx_hunt_point_awards_submission
  ON hunt_point_awards(submission_id);

CREATE INDEX IF NOT EXISTS idx_hunt_reward_claims_submission
  ON hunt_reward_claims(submission_id);
