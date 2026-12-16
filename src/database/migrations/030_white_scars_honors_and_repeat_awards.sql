-- Restore the approved five White Scars Honors and allow repeat active awards.
-- Keep this as a new migration: earlier migrations may already be applied in live databases.
DROP INDEX IF EXISTS idx_honor_active_unique;

UPDATE honors
SET display_name = 'Marksman''s Honour',
    title = '',
    description = 'Bestowed upon Battle-Brothers who demonstrate exceptional marksmanship, precision, and mastery of ranged weaponry',
    icon_url = 'assets/honors/Marksman''s Honour.png'
WHERE honor_key = 'honor_1';

UPDATE honors
SET display_name = 'Purity Seal',
    title = '',
    description = 'Awarded to Battle-Brothers who exemplify outstanding conduct within the Ordu or demonstrate exceptional performance during deployments.',
    icon_url = 'assets/honors/purity seal.png'
WHERE honor_key = 'honor_2';

UPDATE honors
SET display_name = 'Imperialis',
    title = '',
    description = 'Bestowed upon Battle-Brothers who have demonstrated exceptional skill, combat prowess, and mastery of their chosen battlefield discipline.',
    icon_url = 'assets/honors/Imperialis.png'
WHERE honor_key = 'honor_3';

UPDATE honors
SET display_name = 'Iron Skull',
    title = '',
    description = 'Awarded to Battle-Brothers who have demonstrated exemplary leadership, sound judgment, and the ability to guide their fellow warriors, whether within the Ordu or throughout active deployments.',
    icon_url = 'assets/honors/iron skull.png'
WHERE honor_key = 'honor_4';

UPDATE honors
SET display_name = 'Crux Terminatus',
    title = '',
    description = 'Awarded to Battle-Brothers who have successfully completed the trials of the Bladeguard or Sternguard and earned their place within the Spearpoint Brotherhood.',
    icon_url = 'assets/honors/Crux Terminatus.png'
WHERE honor_key = 'honor_5';
