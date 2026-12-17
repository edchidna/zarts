'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPermissionPolicy } = require('../src/permissions/policies');
const { isCommandAllowed } = require('../src/permissions/command-permissions');

function member(id, roleIds = []) {
  return {
    id,
    roles: { cache: new Map(roleIds.map(roleId => [roleId, { id: roleId }])) },
    permissions: { has: () => false }
  };
}

const config = {
  roles: {
    greatKhan: 'great',
    administrator: 'admin',
    highOfficer: 'high',
    auxiliaryOfficer: 'aux',
    nco: 'nco'
  },
  auxiliaryAffiliationRoles: { chaplains: 'reclusiam' },
  authorizedUsers: {
    doubleAar: 'special-user',
    spearpointOfficer: 'spear-user',
    advancedTrialTester: '560078464368115714'
  }
};

function honorInteraction(memberValue, subcommand, honor = null) {
  return {
    commandName: 'honor',
    guild: {},
    member: memberValue,
    options: {
      getSubcommand: () => subcommand,
      getString: name => name === 'honor' ? honor : null
    }
  };
}

test('Honor permissions are High Officer+ except Administrator+ settings', () => {
  const policy = createPermissionPolicy(config);
  const high = member('high-user', ['high']);
  const nco = member('nco-user', ['nco']);
  const admin = member('admin-user', ['admin']);
  assert.equal(isCommandAllowed(honorInteraction(high, 'give', 'honor_1'), policy), true);
  assert.equal(isCommandAllowed(honorInteraction(high, 'remove', 'honor_1'), policy), true);
  assert.equal(isCommandAllowed(honorInteraction(high, 'list'), policy), true);
  assert.equal(isCommandAllowed(honorInteraction(high, 'history'), policy), true);
  assert.equal(isCommandAllowed(honorInteraction(high, 'rename'), policy), false);
  assert.equal(isCommandAllowed(honorInteraction(admin, 'rename'), policy), true);
  assert.equal(isCommandAllowed(honorInteraction(nco, 'give', 'honor_1'), policy), false);
});

test('Reclusiam role is restricted to giving Purity Seal only, even with higher office', () => {
  const policy = createPermissionPolicy(config);
  const reclusiam = member('chaplain', ['reclusiam']);
  const reclusiamHighOfficer = member('chaplain-high', ['reclusiam', 'high']);

  assert.equal(isCommandAllowed(honorInteraction(reclusiam, 'give', 'honor_2'), policy), true);
  assert.equal(isCommandAllowed(honorInteraction(reclusiam, 'give', 'honor_1'), policy), false);
  assert.equal(isCommandAllowed(honorInteraction(reclusiam, 'remove', 'honor_2'), policy), false);
  assert.equal(isCommandAllowed(honorInteraction(reclusiam, 'list'), policy), false);
  assert.equal(isCommandAllowed(honorInteraction(reclusiam, 'history'), policy), false);
  assert.equal(isCommandAllowed(honorInteraction(reclusiam, 'rename'), policy), false);
  assert.equal(isCommandAllowed(honorInteraction(reclusiamHighOfficer, 'give', 'honor_2'), policy), true);
  assert.equal(isCommandAllowed(honorInteraction(reclusiamHighOfficer, 'give', 'honor_1'), policy), false);
  assert.equal(isCommandAllowed(honorInteraction(reclusiamHighOfficer, 'remove', 'honor_2'), policy), false);
});
