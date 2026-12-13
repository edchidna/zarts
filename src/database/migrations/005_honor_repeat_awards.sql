-- White Scars Honor content remains unconfigured until supplied.
DROP INDEX IF EXISTS idx_honor_active_unique;

ALTER TABLE honors ADD COLUMN title TEXT NOT NULL DEFAULT '';
ALTER TABLE honors ADD COLUMN description TEXT NOT NULL DEFAULT '';
ALTER TABLE honors ADD COLUMN icon_url TEXT NOT NULL DEFAULT '';

UPDATE honors SET display_name = '';
