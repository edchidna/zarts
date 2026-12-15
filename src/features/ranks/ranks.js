'use strict';

const MAIN_RANKS = Object.freeze([
  { key: 'neophyte', name: 'Neophyte', roleConfigKey: 'neophyte' },
  { key: 'scout', name: 'Scout', roleConfigKey: 'scout' },
  { key: 'battle_brother', name: 'Battle-Brother', roleConfigKey: 'battleBrother' },
  { key: 'proven_warrior', name: 'Proven Warrior', roleConfigKey: 'provenWarrior' },
  { key: 'veteran', name: 'Veteran', roleConfigKey: 'veteran' },
  { key: 'bladeguard_veteran', name: 'Bladeguard Veteran', roleConfigKey: 'bladeguardVeteran' },
  { key: 'sternguard_veteran', name: 'Sternguard Veteran', roleConfigKey: 'sternguardVeteran' }
]);

const OFFICER_RANKS = Object.freeze([
  { key: 'sergeant', name: 'Sergeant', roleConfigKey: 'officerSergeant' },
  { key: 'veteran_sergeant', name: 'Veteran Sergeant', roleConfigKey: 'officerVeteranSergeant' },
  { key: 'lieutenant', name: 'Lieutenant', roleConfigKey: 'officerLieutenant' },
  { key: 'khan', name: 'Khan', roleConfigKey: 'officerKhan' }
]);

// Each department is ordered from highest rank to lowest rank.
const AUXILIARY_DEPARTMENTS = Object.freeze({
  techmarines: [
    { key: 'master_of_the_forge', name: 'Master of the Forge', roleConfigKey: 'masterOfTheForge' },
    { key: 'forge_lord', name: 'Forge Lord', roleConfigKey: 'forgeLord' },
    { key: 'senior_techmarine', name: 'Senior Techmarine', roleConfigKey: 'seniorTechmarine' },
    { key: 'techmarine', name: 'Techmarine', roleConfigKey: 'techmarine' },
    { key: 'tech_aspirant', name: 'Tech Aspirant', roleConfigKey: 'techAspirant' }
  ],
  chaplains: [
    { key: 'voice_of_the_storm', name: 'Voice of the Storm', roleConfigKey: 'voiceOfTheStorm' },
    { key: 'reclusiarch', name: 'Reclusiarch', roleConfigKey: 'reclusiarch' },
    { key: 'senior_chaplain', name: 'Senior Chaplain', roleConfigKey: 'seniorChaplain' },
    { key: 'chaplain', name: 'Chaplain', roleConfigKey: 'chaplain' },
    { key: 'judiciar', name: 'Judiciar', roleConfigKey: 'judiciar' }
  ],
  stormseers: [
    { key: 'master_of_lore', name: 'Master of Lore', roleConfigKey: 'masterOfLore' },
    { key: 'high_stormseer', name: 'High Stormseer', roleConfigKey: 'highStormseer' },
    { key: 'senior_stormseer', name: 'Senior Stormseer', roleConfigKey: 'seniorStormseer' },
    { key: 'stormseer', name: 'Stormseer', roleConfigKey: 'stormseer' },
    { key: 'storm_aspirant', name: 'Storm Aspirant', roleConfigKey: 'stormAspirant' }
  ],
  emchis: [
    { key: 'chief_emchi', name: 'Chief Emchi', roleConfigKey: 'chiefEmchi' },
    { key: 'senior_emchi', name: 'Senior Emchi', roleConfigKey: 'seniorEmchi' },
    { key: 'emchi', name: 'Emchi', roleConfigKey: 'emchi' },
    { key: 'emchi_aspirant', name: 'Emchi Aspirant', roleConfigKey: 'emchiAspirant' }
  ]
});

const AUTOMATIC_PROMOTION_RULES = Object.freeze({
  // Battle-Brother is officer-issued through /promotion after eligibility is met.
  proven_warrior: {
    requiredPoints: 500,
    qualifyingReport: () => true
  }
});

function resolveMemberRanksFromRoleIds(config = {}, memberRoleIds = []) {
  const roleIds = new Set(
    memberRoleIds instanceof Set ? [...memberRoleIds] :
      Array.isArray(memberRoleIds) ? memberRoleIds.map(String) : []
  );
  const hasRole = roleId => Boolean(roleId && roleIds.has(String(roleId)));

  const mainRank = [...MAIN_RANKS].reverse().find(rank =>
    hasRole(config.rankRoles?.[rank.roleConfigKey])
  ) || null;
  const officerRank = [...OFFICER_RANKS].reverse().find(rank =>
    hasRole(config.rankRoles?.[rank.roleConfigKey])
  ) || null;

  const auxiliaryMatches = [];
  for (const [departmentKey, ranks] of Object.entries(AUXILIARY_DEPARTMENTS)) {
    const matchingRank = ranks.find(rank =>
      hasRole(config.auxiliaryRoles?.[departmentKey]?.[rank.roleConfigKey])
    ) || null;
    const hasAffiliation = hasRole(config.auxiliaryAffiliationRoles?.[departmentKey]);
    if (matchingRank || hasAffiliation) {
      auxiliaryMatches.push({
        departmentKey,
        auxiliaryRankKey: matchingRank?.key || null
      });
    }
  }

  const auxiliary = auxiliaryMatches.length === 1 ? auxiliaryMatches[0] : null;
  return {
    mainRankKey: mainRank?.key || null,
    officerRankKey: officerRank?.key || null,
    auxiliaryDepartmentKey: auxiliary?.departmentKey || null,
    auxiliaryRankKey: auxiliary?.auxiliaryRankKey || null,
    warnings: auxiliaryMatches.length > 1
      ? ['Member has roles in multiple Auxiliary departments; no Auxiliary department was resolved.']
      : []
  };
}

function getRank(key) {
  return MAIN_RANKS.find(rank => rank.key === key) || null;
}

function getRankRoleId(config, rankKey) {
  const rank = getRank(rankKey);
  return rank ? config.rankRoles[rank.roleConfigKey] || null : null;
}

function getOfficerRank(key) {
  return OFFICER_RANKS.find(rank => rank.key === key) || null;
}

function getAuxiliaryRank(departmentKey, rankKey) {
  return AUXILIARY_DEPARTMENTS[departmentKey]?.find(rank => rank.key === rankKey) || null;
}

module.exports = {
  MAIN_RANKS,
  OFFICER_RANKS,
  AUXILIARY_DEPARTMENTS,
  AUTOMATIC_PROMOTION_RULES,
  getRank,
  getRankRoleId,
  getOfficerRank,
  getAuxiliaryRank,
  resolveMemberRanksFromRoleIds
};
