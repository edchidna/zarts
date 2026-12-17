-- Remove queued role changes created by the unauthorized automatic Neophyte baseline.
-- These actions could otherwise be replayed by role recovery after the code fix.
DELETE FROM role_reconciliation_actions
WHERE reason IN (
  'New or returning member Neophyte baseline',
  'Neophyte role reconciliation'
);
