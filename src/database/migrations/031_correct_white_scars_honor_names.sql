-- Ensure the five approved White Scars Honor names are used by command autocomplete.
-- Keep this as a new migration so databases that already applied migration 030 are corrected.
UPDATE honors
SET display_name = 'Marksman''s Honour'
WHERE honor_key = 'honor_1';

UPDATE honors
SET display_name = 'Purity Seal'
WHERE honor_key = 'honor_2';

UPDATE honors
SET display_name = 'Imperialis'
WHERE honor_key = 'honor_3';

UPDATE honors
SET display_name = 'Iron Skull'
WHERE honor_key = 'honor_4';

UPDATE honors
SET display_name = 'Crux Terminatus'
WHERE honor_key = 'honor_5';
