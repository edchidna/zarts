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

module.exports = {
  MAIN_RANKS,
  AUTOMATIC_PROMOTION_RULES,
  getRank,
  getRankRoleId
};
