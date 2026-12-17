'use strict';

// Exact approved Scout-to-Battle-Brother promotion decree.
// Keep wording, paragraph breaks and Markdown formatting unchanged.
const APPROVED_PROMOTION_DECREE_TEMPLATE = [
  '**PROMOTION DECREE**',
  '',
  '**Elevation to {{RANK}}**',
  '',
  '{{MEMBER}}',
  '',
  'By the authority vested in the Chapter Command, and in recognition of your courage, discipline, and unwavering dedication, you are hereby elevated from Scout to {{RANK}} of the **{{BROTHERHOOD}}**.',
  '',
  'You have proven yourself through the trials of the hunt, mastering the ways of reconnaissance and earning your place among the warriors of the Chapter. Today, you leave behind the mantle of an aspirant and stand as a fully initiated son of Chogoris.',
  '',
  'Take up your arms with pride, for you now bear the sacred duty of defending the Chapter\'s honor and carrying the legacy of Jaghatai Khan into battle.',
  '',
  'Ride with the fury of the storm, strike with the speed of the wind, and let no foe stand before you.',
  '',
  'Signed,',
  '{{SIGNER}} — *{{SIGNER_RANK}}* {{WHITE_SCARS}}',
  '',
  '***For the Emperor and the Khan!***'
].join('\n');

module.exports = { APPROVED_PROMOTION_DECREE_TEMPLATE };
