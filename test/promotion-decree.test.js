'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderPromotionDecree, getPromotionDecreeTemplate } = require('../src/features/promotions/decree');
const { APPROVED_PROMOTION_DECREE_TEMPLATE } = require('../src/features/promotions/decree-template');
const { PROMOTION_DECREE_TEMPLATES } = require('../src/features/promotions/decree-catalog');

const decree = {
  user_id: 'member-1',
  rank_name: 'Battle-Brother',
  affiliation_key: 'firefist',
  affiliation_name: 'Firefist Brotherhood',
  actor_user_id: 'officer-1',
  actor_rank_name: 'Lieutenant',
  rank_key: 'battle_brother'
};

const config = {
  brotherhoodRoles: {
    firefist: 'firefist-role-id',
    eagle: 'eagle-role-id'
  },
  rankRoles: { whiteScars: 'white-scars-role-id' }
};

test('promotion decree mentions only the Brotherhood selected by the officer', () => {
  const rendered = renderPromotionDecree(
    'PROMOTION DECREE\n{{MEMBER}} is elevated to {{RANK}} of {{BROTHERHOOD}}.\nSigned by {{SIGNER}}, {{SIGNER_RANK}} {{WHITE_SCARS}}.',
    decree,
    config
  );

  assert.equal(
    rendered,
    'PROMOTION DECREE\n<@member-1> is elevated to Battle-Brother of <@&firefist-role-id>.\nSigned by <@officer-1>, Lieutenant <@&white-scars-role-id>.'
  );
  assert.equal(rendered.includes('eagle-role-id'), false);
});

test('approved Scout-to-Battle-Brother decree preserves the exact wording and paragraph breaks', () => {
  const rendered = renderPromotionDecree(
    APPROVED_PROMOTION_DECREE_TEMPLATE,
    decree,
    config
  );

  assert.equal(rendered, [
    '**PROMOTION DECREE**',
    '',
    '**Elevation to Battle-Brother**',
    '',
    '<@member-1>',
    '',
    'By the authority vested in the Chapter Command, and in recognition of your courage, discipline, and unwavering dedication, you are hereby elevated from Scout to Battle-Brother of the **<@&firefist-role-id>**.',
    '',
    'You have proven yourself through the trials of the hunt, mastering the ways of reconnaissance and earning your place among the warriors of the Chapter. Today, you leave behind the mantle of an aspirant and stand as a fully initiated son of Chogoris.',
    '',
    'Take up your arms with pride, for you now bear the sacred duty of defending the Chapter\'s honor and carrying the legacy of Jaghatai Khan into battle.',
    '',
    'Ride with the fury of the storm, strike with the speed of the wind, and let no foe stand before you.',
    '',
    'Signed,',
    '<@officer-1> — *Lieutenant* <@&white-scars-role-id>',
    '',
    '***For the Emperor and the Khan!***'
  ].join('\n'));
});

test('promotion decree refuses incomplete templates and missing Brotherhood roles', () => {
  assert.throws(
    () => renderPromotionDecree('A promotion message without required fields.', decree, config),
    /missing required placeholder/
  );
  assert.throws(
    () => renderPromotionDecree(APPROVED_PROMOTION_DECREE_TEMPLATE, decree, {
      brotherhoodRoles: {},
      rankRoles: { whiteScars: 'white-scars-role-id' }
    }),
    /Brotherhood role is not configured/
  );
});


test('Scout-to-Battle-Brother uses the approved main-rank decree template', () => {
  assert.ok(getPromotionDecreeTemplate({ rank_key: 'battle_brother' }));
  assert.equal(
    getPromotionDecreeTemplate({ rank_key: 'battle_brother' }),
    PROMOTION_DECREE_TEMPLATES['main:battle_brother'].template
  );
});

test('the approved draft supplies all 27 rank-specific decree templates', () => {
  assert.equal(Object.keys(PROMOTION_DECREE_TEMPLATES).length, 27);
  assert.ok(PROMOTION_DECREE_TEMPLATES['auxiliary:techmarines:tech_aspirant']);
  assert.ok(PROMOTION_DECREE_TEMPLATES['auxiliary:stormseers:storm_aspirant']);
  assert.ok(PROMOTION_DECREE_TEMPLATES['auxiliary:chaplains:judiciar']);
  assert.ok(PROMOTION_DECREE_TEMPLATES['auxiliary:emchis:emchi_aspirant']);
});

test('Auxiliary decree rendering resolves its own affiliation role', () => {
  const auxiliaryDecree = {
    ...decree,
    rank_key: 'auxiliary:techmarines:tech_aspirant',
    affiliation_key: 'brotherhood_of_the_forge'
  };
  const auxiliaryConfig = {
    auxiliaryAffiliationRoles: { techmarines: 'forge-affiliation-role' },
    rankRoles: { whiteScars: 'white-scars-role-id' }
  };
  const rendered = renderPromotionDecree(
    PROMOTION_DECREE_TEMPLATES[auxiliaryDecree.rank_key].template,
    auxiliaryDecree,
    auxiliaryConfig
  );
  assert.match(rendered, /<@&forge-affiliation-role>/);
  assert.match(rendered, /<@member-1>/);
  assert.match(rendered, /<@officer-1>/);
});
