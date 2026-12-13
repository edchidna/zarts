ALTER TABLE aar_reports ADD COLUMN overview_message_id TEXT;
ALTER TABLE aar_reports ADD COLUMN escalation_notified_at TEXT;

CREATE TABLE IF NOT EXISTS aar_escalations (
  report_id INTEGER PRIMARY KEY REFERENCES aar_reports(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent')),
  message_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_aar_escalations_status
  ON aar_escalations(status, created_at);
