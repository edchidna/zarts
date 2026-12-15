'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  inferMemberProgressionFromRoles,
  getNeophyteBaselineRoleActions
} = require('../src/features/ranks/bootstrap');
const { resolveMemberRanksFromRoleIds } = require('../src/features/ranks/ranks');

const config = {
  rankRoles: {
    neophyte: 'neophyte',
    scout: 'scout',
    battleBrother: 'battle-brother',
    provenWarrior: 'proven-warrior',
    veteran: 'veteran',
    bladeguardVeteran: 'bladeguard',
    sternguardVeteran: 'sternguard',
    officerSergeant: 'sergeant',
    officerVeteranSergeant: 'veteran-sergeant',
    officerLieutenant: 'lieutenant',
    officerKhan: 'khan'
  },
  auxiliaryAffiliationRoles: {
    techmarines: 'forge-affiliation',
    chaplains: 'chaplain-affiliation',
    stormseers: 'stormseer-affiliation',
    emchis: 'emchi-affiliation'
  },
  auxiliaryRoles: {
    techmarines: {
      masterOfTheForge: 'master-forge',
      forgeLord: 'forge-lord',
      seniorTechmarine: 'senior-techmarine',
      techmarine: 'techmarine',
      techAspirant: 'tech-aspirant'
    },
    chaplains: {
      voiceOfTheStorm: 'voice-storm',
      reclusiarch: 'reclusiarch',
      seniorChaplain: 'senior-chaplain',
      chaplain: 'chaplain',
      judiciar: 'judiciar'
    },
    stormseers: {
      masterOfLore: 'master-lore',
      highStormseer: 'high-stormseer',
      seniorStormseer: 'senior-stormseer',
      stormseer: 'stormseer',
      stormAspirant: 'storm-aspirant'
    },
    emchis: {
      chiefEmchi: 'chief-emchi',
      seniorEmchi: 'senior-emchi',
      emchi: 'emchi',
      emchiAspirant: 'emchi-aspirant'
    }
  }
};

function memberWithRoles(...roleIds) {
  const roles = new Set(roleIds);
  return { id: 'existing-member', roles: { cache: { has: id => roles.has(id) } } };
}

test('first-startup bootstrap preserves existing main and Officer ranks', () => {
  const result = inferMemberProgressionFromRoles(
    memberWithRoles('battle-brother', 'veteran', 'sergeant', 'lieutenant'),
    config
  );

  assert.equal(result.mainRankKey, 'veteran');
  assert.equal(result.officerRankKey, 'lieutenant');
  assert.equal(result.auxiliaryDepartmentKey, null);
  assert.equal(result.auxiliaryRankKey, null);
  assert.equal(result.warnings.length, 2);
});

test('first-startup bootstrap maps an Auxiliary affiliation and its highest rank', () => {
  const result = inferMemberProgressionFromRoles(
    memberWithRoles('forge-affiliation', 'forge-lord', 'techmarine'),
    config
  );

  assert.equal(result.mainRankKey, 'neophyte');
  assert.equal(result.auxiliaryDepartmentKey, 'techmarines');
  assert.equal(result.auxiliaryRankKey, 'forge_lord');
  assert.deepEqual(result.warnings, []);
});

test('conflicting Auxiliary departments are not guessed', () => {
  const result = inferMemberProgressionFromRoles(
    memberWithRoles('forge-affiliation', 'forge-lord', 'chaplain-affiliation', 'reclusiarch'),
    config
  );

  assert.equal(result.auxiliaryDepartmentKey, null);
  assert.equal(result.auxiliaryRankKey, null);
  assert.equal(result.warnings.length, 1);
});


test('Discord rank resolver does not invent a main rank for an Auxiliary-only member', () => {
  const result = resolveMemberRanksFromRoleIds(config, [
    'forge-affiliation',
    'forge-lord'
  ]);

  assert.equal(result.mainRankKey, null);
  assert.equal(result.officerRankKey, null);
  assert.equal(result.auxiliaryDepartmentKey, 'techmarines');
  assert.equal(result.auxiliaryRankKey, 'forge_lord');
});

test('Discord rank resolver keeps main, Officer and Auxiliary hierarchies separate', () => {
  const result = resolveMemberRanksFromRoleIds(config, [
    'battle-brother',
    'sergeant',
    'forge-affiliation',
    'forge-lord'
  ]);

  assert.equal(result.mainRankKey, 'battle_brother');
  assert.equal(result.officerRankKey, 'sergeant');
  assert.equal(result.auxiliaryDepartmentKey, 'techmarines');
  assert.equal(result.auxiliaryRankKey, 'forge_lord');
});

test('Discord rank resolver chooses the highest role only within each hierarchy', () => {
  const result = resolveMemberRanksFromRoleIds(config, [
    'battle-brother',
    'veteran',
    'sergeant',
    'lieutenant',
    'forge-lord',
    'techmarine'
  ]);

  assert.equal(result.mainRankKey, 'veteran');
  assert.equal(result.officerRankKey, 'lieutenant');
  assert.equal(result.auxiliaryRankKey, 'forge_lord');
});

test('new and returning member role reset preserves only Neophyte and base White Scars roles', () => {
  const actions = getNeophyteBaselineRoleActions({
    roles: {
      greatKhan: 'great-khan',
      administrator: 'administrator',
      highOfficer: 'high-officer',
      auxiliaryOfficer: 'auxiliary-officer',
      nco: 'nco'
    },
    rankRoles: {
      neophyte: 'neophyte',
      scout: 'scout',
      battleBrother: 'battle-brother',
      whiteScars: 'white-scars',
      officerKhan: 'khan'
    },
    brotherhoodRoles: {
      firefist: 'firefist',
      eagle: 'eagle',
      windspeaker: 'windspeaker',
      spearpoint: 'spearpoint'
    },
    auxiliaryAffiliationRoles: {
      techmarines: 'forge-affiliation'
    },
    auxiliaryRoles: {
      techmarines: { masterOfTheForge: 'master-forge' }
    },
    huntRewardRoles: { challengeA: 'hunt-reward' }
  });

  assert.deepEqual(actions[0], { roleId: 'neophyte', actionType: 'add' });
  const removed = actions.slice(1).map(action => action.roleId);
  assert.ok(removed.includes('great-khan'));
  assert.ok(removed.includes('administrator'));
  assert.ok(removed.includes('scout'));
  assert.ok(removed.includes('khan'));
  assert.ok(removed.includes('firefist'));
  assert.ok(removed.includes('forge-affiliation'));
  assert.ok(removed.includes('master-forge'));
  assert.ok(removed.includes('hunt-reward'));
  assert.equal(removed.includes('white-scars'), false);
  assert.equal(removed.includes('neophyte'), false);
});

test('a member without a configured main rank role starts as a Neophyte', () => {
  const result = inferMemberProgressionFromRoles(memberWithRoles(), config);
  assert.equal(result.mainRankKey, 'neophyte');
  assert.equal(result.officerRankKey, null);
});
