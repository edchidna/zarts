CREATE TABLE IF NOT EXISTS trial_pending_completers (
  user_id TEXT NOT NULL REFERENCES members(user_id) ON DELETE CASCADE,
  trial_system TEXT NOT NULL,
  trial_key TEXT NOT NULL,
  submission_id INTEGER NOT NULL REFERENCES trial_submissions(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(user_id, trial_system, trial_key),
  UNIQUE(submission_id, user_id)
);

-- Reserve every completer's Trial key while a submission awaits review.
-- If old pending duplicates exist, the oldest submission receives the claim;
-- later duplicates cannot be approved by the repository.
INSERT OR IGNORE INTO trial_pending_completers
  (user_id, trial_system, trial_key, submission_id)
SELECT tsm.user_id, ts.trial_system, ts.trial_key, ts.id
FROM trial_submission_members tsm
INNER JOIN trial_submissions ts ON ts.id = tsm.submission_id
WHERE ts.status = 'pending' AND tsm.is_completer = 1
ORDER BY ts.id ASC;

CREATE INDEX IF NOT EXISTS idx_trial_pending_completers_submission
  ON trial_pending_completers(submission_id);
