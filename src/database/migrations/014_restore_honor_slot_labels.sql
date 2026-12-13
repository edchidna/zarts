-- Restore the approved initial labels for the ten Honor slots.
-- Their artwork/icon assignments remain intentionally unconfigured.
UPDATE honors
SET display_name = 'Honor ' || CAST(display_order AS TEXT)
WHERE display_name IS NULL OR TRIM(display_name) = '';
