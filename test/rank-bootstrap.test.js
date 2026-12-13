'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { inferMemberProgressionFromRoles } = require('../src/features/ranks/bootstrap');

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

test('a member without a configured main rank role starts as a Neophyte', () => {
  const result = inferMemberProgressionFromRoles(memberWithRoles(), config);
  assert.equal(result.mainRankKey, 'neophyte');
  assert.equal(result.officerRankKey, null);
});
