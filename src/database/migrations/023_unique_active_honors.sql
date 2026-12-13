-- Enforce one active award of each Honor per member while preserving revoked history.
CREATE UNIQUE INDEX IF NOT EXISTS idx_honor_active_unique
  ON honor_awards(user_id, honor_key)
  WHERE active = 1;
