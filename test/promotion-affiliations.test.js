'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getPermittedBrotherhoods,
  getPermittedAuxiliaryAffiliation,
  getRankName,
  getSignerRank
} = require('../src/features/promotions/discord');

test('main and officer ranks expose only their approved Brotherhood choices', () => {
  assert.deepEqual(getPermittedBrotherhoods('main', 'battle_brother').map(item => item.key), ['firefist', 'eagle']);
  assert.deepEqual(getPermittedBrotherhoods('main', 'veteran').map(item => item.key), ['firefist', 'eagle']);
  assert.deepEqual(getPermittedBrotherhoods('main', 'bladeguard_veteran').map(item => item.key), ['spearpoint']);
  assert.deepEqual(getPermittedBrotherhoods('main', 'sternguard_veteran').map(item => item.key), ['spearpoint']);
  assert.deepEqual(getPermittedBrotherhoods('officer', 'sergeant').map(item => item.key), ['firefist', 'eagle', 'windspeaker']);
  assert.deepEqual(getPermittedBrotherhoods('officer', 'veteran_sergeant').map(item => item.key), ['firefist', 'eagle', 'windspeaker', 'spearpoint']);
  assert.deepEqual(getPermittedBrotherhoods('officer', 'lieutenant').map(item => item.key), ['firefist', 'eagle', 'windspeaker', 'spearpoint']);
  assert.deepEqual(getPermittedBrotherhoods('officer', 'khan').map(item => item.key), ['firefist', 'eagle', 'windspeaker', 'spearpoint']);
});

test('each Auxiliary Department requires its own manual single-option affiliation', () => {
  assert.deepEqual(getPermittedAuxiliaryAffiliation('techmarines'), {
    key: 'brotherhood_of_the_forge',
    name: 'Brotherhood of the Forge'
  });
  assert.deepEqual(getPermittedAuxiliaryAffiliation('chaplains'), {
    key: 'reclusiam_of_the_storm',
    name: 'Reclusiam of the Storm'
  });
  assert.deepEqual(getPermittedAuxiliaryAffiliation('stormseers'), {
    key: 'brotherhood_of_the_storm',
    name: 'Brotherhood of the Storm'
  });
  assert.deepEqual(getPermittedAuxiliaryAffiliation('emchis'), {
    key: 'apothecarion_of_the_khan',
    name: 'Apothecarion of the Khan'
  });
  assert.equal(getPermittedAuxiliaryAffiliation('unknown'), null);
});

test('promotion names and signer rank use the exact hierarchy titles', () => {
  assert.equal(getRankName('main', 'battle_brother'), 'Battle-Brother');
  assert.equal(getRankName('officer', 'veteran_sergeant'), 'Veteran Sergeant');
  assert.equal(getRankName('auxiliary', 'master_of_the_forge', 'techmarines'), 'Master of the Forge');

  const roles = new Map([
    ['nco', {}],
    ['high', {}],
    ['great', {}]
  ]);
  const member = { roles: { cache: roles } };
  assert.equal(getSignerRank(member, {
    roles: {
      greatKhan: 'great',
      administrator: 'admin',
      highOfficer: 'high',
      auxiliaryOfficer: 'aux',
      nco: 'nco'
    }
  }), 'Great Khan');
});
