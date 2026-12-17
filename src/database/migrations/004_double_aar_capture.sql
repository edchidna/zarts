-- Capture event eligibility at submission time so later expiry cannot change awards.
ALTER TABLE aar_reports
  ADD COLUMN double_aar_applied INTEGER NOT NULL DEFAULT 0
  CHECK (double_aar_applied IN (0, 1));

ALTER TABLE hunt_submissions
  ADD COLUMN double_aar_applied INTEGER NOT NULL DEFAULT 0
  CHECK (double_aar_applied IN (0, 1));
