'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getPromotionRoleId,
  getPreviousRoleId,
  getSignerRank
} = require('../src/features/promotions/discord');

const config = {
  rankRoles: {
    battleBrother: 'role-battle-brother',
    officerSergeant: 'role-sergeant',
    officerVeteranSergeant: 'role-veteran-sergeant'
  },
  auxiliaryRoles: {
    techmarines: {
      masterOfTheForge: 'role-master-of-the-forge',
      forgeLord: 'role-forge-lord',
      seniorTechmarine: 'role-senior-techmarine',
      techmarine: 'role-techmarine',
      techAspirant: 'role-tech-aspirant'
    }
  }
};

test('promotion role lookup resolves main, officer and auxiliary ranks', () => {
  assert.equal(
    getPromotionRoleId(config, 'main', null, 'battle_brother'),
    'role-battle-brother'
  );
  assert.equal(
    getPromotionRoleId(config, 'officer', null, 'sergeant'),
    'role-sergeant'
  );
  assert.equal(
    getPromotionRoleId(config, 'auxiliary', 'techmarines', 'tech_aspirant'),
    'role-tech-aspirant'
  );
  assert.equal(
    getPromotionRoleId(config, 'auxiliary', 'chaplains', 'chaplain'),
    null
  );
});

test('promotion role lookup resolves the previous role for replacement', () => {
  assert.equal(
    getPreviousRoleId(config, 'officer', null, 'sergeant'),
    'role-sergeant'
  );
  assert.equal(
    getPreviousRoleId(config, 'auxiliary', 'techmarines', 'tech_aspirant'),
    'role-tech-aspirant'
  );
  assert.equal(getPreviousRoleId(config, 'main', null, 'none'), null);
});


test('promotion decree signer displays the highest specific rank within the officer authority hierarchy', () => {
  const member = roleIds => ({
    roles: { cache: new Map(roleIds.map(id => [id, { id }])) }
  });
  const signerConfig = {
    roles: {
      greatKhan: 'great-khan',
      administrator: 'administrator',
      highOfficer: 'high-officer',
      auxiliaryOfficer: 'auxiliary-officer',
      nco: 'nco'
    },
    rankRoles: {
      officerSergeant: 'sergeant',
      officerVeteranSergeant: 'veteran-sergeant',
      officerLieutenant: 'lieutenant',
      officerKhan: 'khan'
    },
    auxiliaryRoles: {
      techmarines: { masterOfTheForge: 'master-forge', forgeLord: 'forge-lord' }
    }
  };

  assert.equal(
    getSignerRank(member(['high-officer', 'lieutenant', 'auxiliary-officer', 'master-forge']), signerConfig),
    'Lieutenant'
  );
  assert.equal(
    getSignerRank(member(['nco', 'sergeant', 'veteran-sergeant']), signerConfig),
    'Veteran Sergeant'
  );
  assert.equal(
    getSignerRank(member(['auxiliary-officer', 'master-forge', 'forge-lord']), signerConfig),
    'Master of the Forge'
  );
  assert.equal(
    getSignerRank(member(['administrator']), signerConfig),
    'Administrator'
  );
  assert.equal(
    getSignerRank(member(['administrator', 'auxiliary-officer', 'forge-lord']), signerConfig),
    'Forge Lord'
  );
  assert.equal(
    getSignerRank(member(['administrator', 'high-officer', 'lieutenant']), signerConfig),
    'Lieutenant'
  );
});
