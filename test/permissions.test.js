'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createPermissionPolicy } = require('../src/permissions/policies');
const { getHelpEntries } = require('../src/features/help/discord');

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
    nco: 'nco',
    spearpointOfficer: 'spear',
  },
  authorizedUsers: {
    doubleAar: 'special-user',
    spearpointOfficer: 'spear-user',
    advancedTrialTester: '560078464368115714'
  }
};

test('Only Great Khan can bypass Trial eligibility checks', () => {
  const policy = createPermissionPolicy(config);
  const greatKhan = member('great-khan', ['great']);
  const administrator = member('administrator', ['admin']);
  const highOfficer = member('high-officer', ['high']);
  assert.equal(policy.canBypassTrialEligibility(greatKhan), true);
  assert.equal(policy.canBypassTrialEligibility(administrator), false);
  assert.equal(policy.canBypassTrialEligibility(highOfficer), false);
});


test('only the designated tester, Great Khan, and Administrator can bypass Advanced Trial eligibility', () => {
  const policy = createPermissionPolicy(config);
  assert.equal(policy.canBypassAdvancedTrialEligibility(member('560078464368115714')), true);
  assert.equal(policy.canBypassAdvancedTrialEligibility(member('great-khan', ['great'])), true);
  assert.equal(policy.canBypassAdvancedTrialEligibility(member('administrator', ['admin'])), true);
  assert.equal(policy.canBypassAdvancedTrialEligibility(member('high-officer', ['high'])), false);
  assert.equal(policy.canBypassAdvancedTrialEligibility(member('ordinary-user')), false);
  assert.equal(policy.canBypassTrialEligibility(member('administrator', ['admin'])), false);
  assert.equal(policy.canBypassTrialEligibility(member('560078464368115714')), false);
});

test('main hierarchy permissions include roles above the minimum', () => {
  const policy = createPermissionPolicy(config);
  assert.equal(policy.canManagePoints(member('nco-user', ['nco'])), true);
  assert.equal(policy.canManagePoints(member('aux-user', ['aux'])), true);
  assert.equal(policy.canManagePoints(member('member', [])), false);
});

test('hunt safety review treats NCO and Auxiliary Officer equally', () => {
  const policy = createPermissionPolicy(config);
  assert.equal(policy.canReviewHuntSafety(member('nco-user', ['nco'])), true);
  assert.equal(policy.canReviewHuntSafety(member('aux-user', ['aux'])), true);
  assert.equal(policy.canResolveHuntRewardConflict(member('aux-user', ['aux'])), false);
});

test('Double AAR accepts Great Khan, authorized user, or configured authorized role', () => {
  const policy = createPermissionPolicy(config);
  assert.equal(policy.canActivateDoubleAar(member('great-user', ['great'])), true);
  assert.equal(policy.canActivateDoubleAar(member('special-user')), true);
  assert.equal(policy.canActivateDoubleAar(member('role-authorized', ['double-aar-role'])), false);
  assert.equal(policy.canActivateDoubleAar(member('other-user', ['admin'])), false);
});

test('trial reviewer authorities remain separate', () => {
  const policy = createPermissionPolicy(config);
  assert.equal(policy.canReviewBattleLineTrial(member('nco-user', ['nco'])), true);
  assert.equal(policy.canReviewVeteranEliteTrial(member('nco-user', ['nco'])), false);
  assert.equal(policy.canReviewVeteranEliteTrial(member('spear-user')), true);
});

test('Honor and AAR review permissions follow the approved Chapter hierarchy', () => {
  const policy = createPermissionPolicy(config);
  assert.equal(policy.canManageHonorAwards(member('high-user', ['high'])), true);
  assert.equal(policy.canManageHonorAwards(member('aux-user', ['aux'])), false);
  assert.equal(policy.canViewHonorList(member('nco-user', ['nco'])), false);
  assert.equal(policy.canManageHonorSettings(member('high-user', ['high'])), false);
  assert.equal(policy.canManageHonorSettings(member('aux-user', ['aux'])), false);
  assert.equal(policy.canManageHonorSettings(member('nco-user', ['nco'])), false);
  assert.equal(policy.canManageHonorSettings(member('admin-user', ['admin'])), true);
  assert.equal(policy.canReviewAar(member('nco-user', ['nco'])), true);
  assert.equal(policy.canReviewNeophyteTrial(member('nco-user', ['nco'])), true);
  assert.equal(policy.canReviewAar(member('aux-user', ['aux'])), false);
  assert.equal(policy.canReviewAar(member('high-user', ['high'])), true);
  assert.equal(policy.canReviewAar(member('admin-user', ['admin'])), true);
  assert.equal(policy.canReviewAar(member('khan-user', ['great'])), true);
  assert.equal(policy.canReviewAar(member('ordinary-user')), false);
  assert.equal(policy.canReviewAar({
    ...member('discord-admin'),
    permissions: { has: () => true }
  }), true);
});

test('only High Officer and above can resolve Hunt reward discrepancies', () => {
  const policy = createPermissionPolicy(config);
  assert.equal(policy.canResolveHuntRewardConflict(member('high-user', ['high'])), true);
  assert.equal(policy.canResolveHuntRewardConflict(member('aux-user', ['aux'])), false);
  assert.equal(policy.canResolveHuntRewardConflict(member('nco-user', ['nco'])), false);
});

test('/help reflects the same role permissions as command execution', () => {
  const policy = createPermissionPolicy(config);
  const publicCommands = getHelpEntries(member('ordinary', []), policy).map(item => item.command);
  assert.deepEqual(publicCommands, ['/ping', '/help', '/orduhistory [member]']);

  const highCommands = getHelpEntries(member('high-user', ['high']), policy).map(item => item.command);
  assert.ok(highCommands.includes('/honor give|remove|list|history'));
  assert.ok(highCommands.includes('/hunt-reward resolve'));
  assert.ok(!highCommands.includes('/auditlog view|cleanup'));

  const adminCommands = getHelpEntries(member('admin-user', ['admin']), policy).map(item => item.command);
  assert.ok(adminCommands.includes('/auditlog view|cleanup'));
  assert.ok(adminCommands.includes('/honor rename|layout'));
});

test('only the designated tester, Great Khan, and Administrator can bypass Keshig eligibility', () => {
  const policy = createPermissionPolicy(config);
  assert.equal(policy.canBypassKeshigTrialEligibility(member('560078464368115714')), true);
  assert.equal(policy.canBypassKeshigTrialEligibility(member('great-khan', ['great'])), true);
  assert.equal(policy.canBypassKeshigTrialEligibility(member('administrator', ['admin'])), true);
  assert.equal(policy.canBypassKeshigTrialEligibility(member('high-officer', ['high'])), false);
  assert.equal(policy.canBypassKeshigTrialEligibility(member('ordinary-user')), false);
});
