-- Migration 034: persistent per-submission escalation deadlines.
CREATE TABLE IF NOT EXISTS pending_report_escalations (
  report_type TEXT NOT NULL CHECK (report_type IN ('aar', 'hunt')),
  report_id INTEGER NOT NULL,
  due_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent')),
  next_attempt_at TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  message_id TEXT,
  last_error TEXT,
  lock_token TEXT,
  locked_until TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  PRIMARY KEY (report_type, report_id)
);
CREATE INDEX IF NOT EXISTS idx_pending_report_escalations_due
  ON pending_report_escalations(status, due_at, next_attempt_at, locked_until);
INSERT OR IGNORE INTO pending_report_escalations (report_type, report_id, due_at)
SELECT 'aar', r.id, datetime(r.submitted_at, '+1 hour')
FROM aar_reports r
WHERE r.status = 'pending'
  AND NOT EXISTS (
    SELECT 1 FROM aar_escalations e
    WHERE e.report_id = r.id AND e.status = 'sent'
  );
INSERT OR IGNORE INTO pending_report_escalations (report_type, report_id, due_at)
SELECT 'hunt', h.id, datetime(h.submitted_at, '+1 hour')
FROM hunt_submissions h
WHERE h.status IN ('pending', 'flagged')
  AND NOT EXISTS (
    SELECT 1 FROM hunt_escalations e
    WHERE e.submission_id = h.id AND e.status = 'sent'
  );
ALTER TABLE hunt_safety_alerts ADD COLUMN next_attempt_at TEXT;
ALTER TABLE hunt_safety_alerts ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE hunt_safety_alerts ADD COLUMN lock_token TEXT;
ALTER TABLE hunt_safety_alerts ADD COLUMN locked_until TEXT;
UPDATE hunt_safety_alerts SET next_attempt_at = created_at WHERE next_attempt_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_hunt_safety_alerts_due
  ON hunt_safety_alerts(status, next_attempt_at, locked_until);
DELETE FROM scheduler_jobs WHERE job_key IN ('pending_aar_escalation', 'pending_hunt_notifications');
