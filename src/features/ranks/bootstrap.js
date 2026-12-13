'use strict';

const { ensureMember } = require('../../database/repositories/members');
const {
  MAIN_RANKS,
  OFFICER_RANKS,
  AUXILIARY_DEPARTMENTS
} = require('./ranks');

function hasRole(member, roleId) {
  return Boolean(roleId && member?.roles?.cache?.has(roleId));
}

function inferMemberProgressionFromRoles(member, config) {
  const warnings = [];

  const matchingMainRanks = MAIN_RANKS.filter(rank =>
    hasRole(member, config.rankRoles?.[rank.roleConfigKey])
  );
  const mainRank = matchingMainRanks[matchingMainRanks.length - 1] || null;
  if (matchingMainRanks.length > 1) {
    warnings.push(
      `Member ${member.id} has multiple main rank roles; using highest configured rank ${mainRank.key}.`
    );
  }

  const matchingOfficerRanks = OFFICER_RANKS.filter(rank =>
    hasRole(member, config.rankRoles?.[rank.roleConfigKey])
  );
  const officerRank = matchingOfficerRanks[matchingOfficerRanks.length - 1] || null;
  if (matchingOfficerRanks.length > 1) {
    warnings.push(
      `Member ${member.id} has multiple Officer rank roles; using highest configured rank ${officerRank.key}.`
    );
  }

  const auxiliaryCandidates = [];
  for (const [departmentKey, ranks] of Object.entries(AUXILIARY_DEPARTMENTS)) {
    const hasAffiliation = hasRole(
      member,
      config.auxiliaryAffiliationRoles?.[departmentKey]
    );
    const matchingRanks = ranks.filter(rank =>
      hasRole(member, config.auxiliaryRoles?.[departmentKey]?.[rank.roleConfigKey])
    );

    if (hasAffiliation || matchingRanks.length > 0) {
      auxiliaryCandidates.push({
        departmentKey,
        ranks,
        matchingRanks
      });
    }
  }

  let auxiliaryDepartmentKey = null;
  let auxiliaryRankKey = null;

  if (auxiliaryCandidates.length === 1) {
    auxiliaryDepartmentKey = auxiliaryCandidates[0].departmentKey;
    // Auxiliary rank arrays are ordered highest to lowest.
    auxiliaryRankKey = auxiliaryCandidates[0].matchingRanks[0]?.key || null;
  } else if (auxiliaryCandidates.length > 1) {
    warnings.push(
      `Member ${member.id} has roles in multiple Auxiliary departments; no Auxiliary department was inferred.`
    );
  }

  return {
    mainRankKey: mainRank?.key || 'neophyte',
    officerRankKey: officerRank?.key || null,
    auxiliaryDepartmentKey,
    auxiliaryRankKey,
    warnings
  };
}


function getNeophyteBaselineRoleActions(config) {
  const neophyteRoleId = config.rankRoles?.neophyte;
  const whiteScarsRoleId = config.rankRoles?.whiteScars;
  const rolesToClear = new Set([
    ...['greatKhan', 'administrator', 'highOfficer', 'auxiliaryOfficer', 'nco']
      .map(key => config.roles?.[key]),
    ...Object.values(config.rankRoles || {}),
    ...Object.values(config.brotherhoodRoles || {}),
    ...Object.values(config.auxiliaryAffiliationRoles || {}),
    ...Object.values(config.huntRewardRoles || {}),
    ...Object.values(config.auxiliaryRoles || {}).flatMap(roles =>
      Object.values(roles || {})
    )
  ].filter(roleId =>
    roleId &&
    roleId !== neophyteRoleId &&
    roleId !== whiteScarsRoleId
  ));

  return [
    ...(neophyteRoleId ? [{ roleId: neophyteRoleId, actionType: 'add' }] : []),
    ...[...rolesToClear].map(roleId => ({ roleId, actionType: 'remove' }))
  ];
}

async function ensureMemberFromDiscord(member, config) {
  const progression = inferMemberProgressionFromRoles(member, config);
  for (const warning of progression.warnings) {
    console.warn('[Zarts member bootstrap] ' + warning);
  }
  return ensureMember(
    member.id,
    member.guild.id,
    member.joinedAt?.toISOString() || null,
    progression
  );
}

module.exports = {
  inferMemberProgressionFromRoles,
  getNeophyteBaselineRoleActions,
  ensureMemberFromDiscord
};
