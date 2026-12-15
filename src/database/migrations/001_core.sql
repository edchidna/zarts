-- Zarts core identity, rank and durable settings.
CREATE TABLE IF NOT EXISTS members (
  user_id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  joined_at TEXT,
  main_rank_key TEXT NOT NULL DEFAULT 'unassigned',
  auxiliary_department_key TEXT,
  auxiliary_rank_key TEXT,
  membership_status TEXT NOT NULL DEFAULT 'active'
    CHECK (membership_status IN ('active', 'departed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_members_guild_status
  ON members(guild_id, membership_status);

CREATE TABLE IF NOT EXISTS bot_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS scheduler_jobs (
  job_key TEXT PRIMARY KEY,
  last_started_at TEXT,
  last_completed_at TEXT,
  next_run_at TEXT,
  status TEXT NOT NULL DEFAULT 'idle'
    CHECK (status IN ('idle', 'running', 'failed')),
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
