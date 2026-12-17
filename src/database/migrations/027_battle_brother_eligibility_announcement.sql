ALTER TABLE promotion_eligibility
  ADD COLUMN announcement_report_id INTEGER REFERENCES aar_reports(id);
