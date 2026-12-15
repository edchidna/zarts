'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getAuxiliaryRoleIds,
  hasAnyAuxiliaryRole
} = require('../src/discord/events/auxiliary-role-sync');

const config = {
  auxiliaryAffiliationRoles: {
    techmarines: 'forge-affiliation',
    chaplains: 'chaplain-affiliation'
  },
  auxiliaryRoles: {
    techmarines: {
      masterOfTheForge: 'master-forge',
      techAspirant: 'tech-aspirant'
    },
    chaplains: {
      judiciar: 'judiciar'
    }
  }
};

function memberWithRoles(...ids) {
  const roles = new Set(ids);
  return { roles: { cache: { has: id => roles.has(id) } } };
}

test('Auxiliary role lookup includes every affiliation and rank role', () => {
  assert.deepEqual(getAuxiliaryRoleIds(config), [
    'forge-affiliation',
    'chaplain-affiliation',
    'master-forge',
    'tech-aspirant',
    'judiciar'
  ]);
});

test('Auxiliary progression is retained while any Auxiliary role remains', () => {
  assert.equal(hasAnyAuxiliaryRole(memberWithRoles('forge-affiliation'), config), true);
  assert.equal(hasAnyAuxiliaryRole(memberWithRoles('tech-aspirant'), config), true);
  assert.equal(hasAnyAuxiliaryRole(memberWithRoles('judiciar'), config), true);
});

test('Auxiliary progression can be cleared when all Auxiliary roles are gone', () => {
  assert.equal(hasAnyAuxiliaryRole(memberWithRoles('battle-brother'), config), false);
});
