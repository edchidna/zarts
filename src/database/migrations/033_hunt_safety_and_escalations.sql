-- Track overdue Hunt reviews separately from AAR reports.
CREATE TABLE IF NOT EXISTS hunt_escalations (
  submission_id INTEGER PRIMARY KEY REFERENCES hunt_submissions(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent')),
  message_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_hunt_escalations_status
  ON hunt_escalations(status, created_at);

-- Store one detailed, retryable NCO warning for each potentially duplicated Hunt.
CREATE TABLE IF NOT EXISTS hunt_safety_alerts (
  submission_id INTEGER PRIMARY KEY REFERENCES hunt_submissions(id) ON DELETE CASCADE,
  previous_submission_id INTEGER NOT NULL,
  metadata_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent')),
  message_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  sent_at TEXT,
  last_error TEXT
);

CREATE INDEX IF NOT EXISTS idx_hunt_safety_alerts_status
  ON hunt_safety_alerts(status, created_at);
