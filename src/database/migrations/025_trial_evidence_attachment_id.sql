-- Persist Discord attachment IDs so reviewed Trial cards can retain their evidence.
ALTER TABLE trial_evidence ADD COLUMN attachment_id TEXT;
