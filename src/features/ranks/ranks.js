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
  battle_brother: {
    requiredPoints: 50,
    qualifyingReport: report =>
      report.game_mode === 'operations' &&
      ['Lethal', 'Absolute'].includes(report.difficulty)
  },
  proven_warrior: {
    requiredPoints: 500,
    qualifyingReport: () => true
  }
});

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
  getAuxiliaryRank
};
