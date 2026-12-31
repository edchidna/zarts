-- Configure the three Laurel distinctions in Honor slots 6–8.
-- Slots 9–10 remain reserved and unchanged.
UPDATE honors
SET display_name = 'Green Laurels',
    title = '',
    description = 'Awarded to brothers who demonstrate exceptional skill, initiative, and dedication to the Ordu.',
    icon_url = 'assets/honors/Green Laurels.png'
WHERE honor_key = 'honor_6';

UPDATE honors
SET display_name = 'Crimson Laurels',
    title = '',
    description = 'Awarded to brothers whose exceptional achievements go beyond ordinary expectations.',
    icon_url = 'assets/honors/Crimson Laurels.png'
WHERE honor_key = 'honor_7';

UPDATE honors
SET display_name = 'Gold Laurels',
    title = '',
    description = 'The highest of the three Laurel distinctions, bestowed upon brothers whose service and accomplishments have left an extraordinary mark upon the Ordu Jaghatai.',
    icon_url = 'assets/honors/Gold Laurels.png'
WHERE honor_key = 'honor_8';
