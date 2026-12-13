'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getPromotionRoleId,
  getPreviousRoleId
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
