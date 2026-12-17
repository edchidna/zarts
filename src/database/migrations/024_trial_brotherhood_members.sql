ALTER TABLE trial_submission_members
  ADD COLUMN is_brotherhood_member INTEGER NOT NULL DEFAULT 0
  CHECK (is_brotherhood_member IN (0, 1));

-- Older Neophyte submissions automatically included the submitter in
-- participants_json. Treat only the separately selected non-submitter
-- participants as Brotherhood Members when recovering existing records.
UPDATE trial_submission_members
SET is_brotherhood_member = 1
WHERE is_completer = 0
  AND user_id <> (
    SELECT submitter_id
    FROM trial_submissions
    WHERE trial_submissions.id = trial_submission_members.submission_id
  )
  AND EXISTS (
    SELECT 1
    FROM trial_submissions
    WHERE trial_submissions.id = trial_submission_members.submission_id
      AND trial_submissions.trial_system = 'neophyte'
  );
