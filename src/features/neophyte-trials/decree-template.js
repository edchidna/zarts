'use strict';

// This is the exact approved White Scars Neophyte graduation decree.
// Keep wording, paragraph breaks and Markdown formatting unchanged.
const APPROVED_GRADUATION_DECREE_TEMPLATE = [
  '**PROMOTION DECREE**',
  '',
  '**Elevation to Scout of the Windspeaker Brotherhood**',
  '',
  '{{GRADUATES}}',
  '',
  'By the authority vested in the Chapter Command, and in recognition of your dedication, discipline, and perseverance, you are hereby promoted from **Neophyte to Scout** of the **{{WINDSPEAKER_BROTHERHOOD}}**.',
  '',
  'You have endured the trials of an aspirant and taken your first steps toward becoming a true son of Chogoris. Now, you shall learn the ways of the hunter, mastering stealth, reconnaissance, and the art of striking swiftly and without warning. Let the open plains be your training ground, the hunt your teacher, and the teachings of Jaghatai Khan your guide.',
  '',
  'Signed,',
  '{{APPROVING_OFFICER}} — *{{APPROVING_OFFICER_RANK}}* {{WHITE_SCARS}}',
  '',
  '***For Emperor and the Khan!***'
].join('\n');

module.exports = { APPROVED_GRADUATION_DECREE_TEMPLATE };
