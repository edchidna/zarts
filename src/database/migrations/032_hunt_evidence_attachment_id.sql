-- Persist Discord attachment IDs so reviewed Hunt cards can retain their evidence.
ALTER TABLE hunt_evidence ADD COLUMN attachment_id TEXT;
