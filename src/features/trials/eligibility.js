'use strict';

const { execute } = require('../../database/client');
const { getMemberAarPoints } = require('../../database/repositories/points');
const { MAIN_RANKS, AUXILIARY_DEPARTMENTS, resolveMemberRanksFromRoleIds } = require('../ranks/ranks');

const ADVANCED_TRIAL_RULES = Object.freeze({
  veteran: {
    requiredPoints: 500,
    requiredMainRank: 'proven_warrior',
    requiredRoleKey: 'provenWarrior',
    label: 'Veteran'
  },
  bladeguard_veteran: {
    requiredPoints: 1250,
    requiredMainRank: 'veteran',
    requiredRoleKey: 'veteran',
    label: 'Bladeguard Veteran'
  },
  sternguard_veteran: {
    requiredPoints: 1250,
    requiredMainRank: 'veteran',
    requiredRoleKey: 'veteran',
    label: 'Sternguard Veteran'
  }
});

const OFFICER_TRIAL_RULES = Object.freeze({
  sergeant: {
    requiredPoints: 250,
    requiredMainRanks: ['battle_brother', 'proven_warrior', 'veteran'],
    requiredOfficerRank: null,
    label: 'Sergeant'
  },
  veteran_sergeant: {
    requiredPoints: 500,
    requiredMainRank: null,
    requiredOfficerRank: 'sergeant',
    label: 'Veteran Sergeant'
  },
  lieutenant: {
    requiredPoints: 1000,
    requiredMainRank: null,
    requiredOfficerRank: 'veteran_sergeant',
    label: 'Lieutenant'
  },
  khan: {
    requiredPoints: 1500,
    requiredMainRank: null,
    requiredOfficerRank: 'lieutenant',
    label: 'Khan'
  }
});

async function getMemberProgression(userId) {
  const result = await execute({
    sql: `
      SELECT main_rank_key, officer_rank_key, auxiliary_department_key,
             auxiliary_rank_key
      FROM members
      WHERE user_id = ? AND membership_status = 'active'
    `,
    args: [userId]
  });
  if (!result.rows[0]) return null;

  return {
    ...result.rows[0],
    points: await getMemberAarPoints(userId)
  };
}

async function getTrialKeys(userId, trialSystem) {
  const result = await execute({
    sql: `
      SELECT trial_key FROM trial_progress
      WHERE user_id = ? AND trial_system = ?
    `,
    args: [userId, trialSystem]
  });
  return new Set(result.rows.map(row => String(row.trial_key)));
}

async function checkAdvancedTrialEligibility(userId, trialKey, rankRoles, memberRoleIds = []) {
  const rule = ADVANCED_TRIAL_RULES[trialKey];
  if (!rule) return { eligible: false, reason: 'Unknown Advanced Trial.' };

  const member = await getMemberProgression(userId);
  if (!member) return { eligible: false, reason: 'Member record not found.' };

  const currentRanks = resolveMemberRanksFromRoleIds({ rankRoles }, memberRoleIds);
  const currentRank = currentRanks.mainRankKey || 'none';
  const hasRequiredRank = currentRanks.mainRankKey === rule.requiredMainRank;
  const eligible = member.points >= rule.requiredPoints && hasRequiredRank;

  return {
    eligible,
    trialKey,
    trialName: rule.label,
    requiredRank: rule.requiredMainRank,
    currentRank,
    requiredPoints: rule.requiredPoints,
    currentPoints: member.points,
    reason: eligible
      ? null
      : `Requires ${rule.requiredMainRank.replaceAll('_', ' ')} and ${rule.requiredPoints} AAR Points.`
  };
}

async function checkOfficerTrialEligibility(userId, trialKey, rankRoles = null, memberRoleIds = null) {
  const rule = OFFICER_TRIAL_RULES[trialKey];
  if (!rule) return { eligible: false, reason: 'Unknown Officer Trial.' };

  const member = await getMemberProgression(userId);
  if (!member) return { eligible: false, reason: 'Member record not found.' };

  const currentRanks = memberRoleIds === null
    ? null
    : resolveMemberRanksFromRoleIds({ rankRoles }, memberRoleIds);
  const currentMainRank = currentRanks
    ? (currentRanks.mainRankKey || 'none')
    : member.main_rank_key;
  const currentOfficerRank = currentRanks
    ? (currentRanks.officerRankKey || 'none')
    : (member.officer_rank_key || 'none');
  const requiredMainRanks = rule.requiredMainRanks || (
    rule.requiredMainRank ? [rule.requiredMainRank] : null
  );
  const roleIds = memberRoleIds instanceof Set
    ? memberRoleIds
    : new Set((memberRoleIds || []).map(String));
  const rankEligible = requiredMainRanks
    ? memberRoleIds === null
      ? requiredMainRanks.includes(member.main_rank_key)
      : requiredMainRanks.some(rankKey => {
        const rank = MAIN_RANKS.find(item => item.key === rankKey);
        const roleId = rank ? rankRoles?.[rank.roleConfigKey] : null;
        return Boolean(roleId && roleIds.has(String(roleId)));
      })
    : currentOfficerRank === rule.requiredOfficerRank;

  const eligible = rankEligible && member.points >= rule.requiredPoints;
  return {
    eligible,
    trialKey,
    trialName: rule.label,
    requiredRank: requiredMainRanks
      ? requiredMainRanks.join(' / ')
      : rule.requiredOfficerRank,
    currentRank: requiredMainRanks ? currentMainRank : currentOfficerRank,
    requiredPoints: rule.requiredPoints,
    currentPoints: member.points,
    reason: eligible
      ? null
      : `Requires ${requiredMainRanks ? requiredMainRanks.join(' / ') : rule.requiredOfficerRank} rank and ${rule.requiredPoints} AAR Points.`
  };
}


const KESHIG_TRIAL_RULES = Object.freeze({
  ebon_keshig: {
    requiredPoints: 500,
    requiredRanks: ['veteran'],
    label: 'Ebon Keshig'
  },
  golden_keshig: {
    requiredPoints: 1500,
    requiredRanks: ['bladeguard_veteran', 'sternguard_veteran'],
    label: 'Golden Keshig'
  }
});

async function checkKeshigTrialEligibility(userId, trialKey, rankRoles, memberRoleIds = []) {
  const rule = KESHIG_TRIAL_RULES[trialKey];
  if (!rule) return { eligible: false, reason: 'Unknown Keshig Trial.' };
  const member = await getMemberProgression(userId);
  if (!member) return { eligible: false, reason: 'Member record not found.' };

  const roleIds = new Set((memberRoleIds instanceof Set ? [...memberRoleIds] : memberRoleIds).map(String));
  const requiredRoleKeys = rule.requiredRanks.map(rankKey =>
    MAIN_RANKS.find(rank => rank.key === rankKey)
  );
  const matchedRank = requiredRoleKeys.find(rank =>
    rank && rankRoles?.[rank.roleConfigKey] && roleIds.has(String(rankRoles[rank.roleConfigKey]))
  );
  const resolved = resolveMemberRanksFromRoleIds({ rankRoles }, [...roleIds]);
  const currentRank = resolved.mainRankKey || 'none';
  const eligible = Boolean(matchedRank) && member.points >= rule.requiredPoints;
  const requiredRank = rule.requiredRanks
    .map(key => key.split('_').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' '))
    .join(' OR ');

  return {
    eligible,
    trialKey,
    trialName: rule.label,
    requiredRank,
    currentRank: currentRank.replaceAll('_', ' '),
    requiredPoints: rule.requiredPoints,
    currentPoints: member.points,
    reason: eligible ? null : `Requires ${requiredRank} and ${rule.requiredPoints} AAR Points.`
  };
}

async function checkKhanStratagemCompletion(userId) {
  const keys = await getTrialKeys(userId, 'officer');
  const required = [
    'khan_inferno',
    'khan_decapitation',
    'khan_fall_of_atreus',
    'khan_vortex'
  ];
  return {
    completed: required.every(key => keys.has(key)),
    approvedCount: required.filter(key => keys.has(key)).length,
    requiredCount: required.length
  };
}

async function checkAuxiliaryPromotionEligibility(userId, departmentKey, targetRankKey, roleContext = null) {
  const ranks = AUXILIARY_DEPARTMENTS[departmentKey];
  if (!ranks) return { eligible: false, reason: 'Unknown auxiliary department.' };

  const targetIndex = ranks.findIndex(rank => rank.key === targetRankKey);
  if (targetIndex < 0) return { eligible: false, reason: 'Unknown auxiliary rank.' };

  const member = await getMemberProgression(userId);
  if (!member) return { eligible: false, reason: 'Member record not found.' };

  const currentRanks = roleContext
    ? resolveMemberRanksFromRoleIds(roleContext, roleContext.memberRoleIds || [])
    : null;
  const currentDepartment = currentRanks
    ? currentRanks.auxiliaryDepartmentKey
    : member.auxiliary_department_key;
  const currentRank = currentRanks
    ? currentRanks.auxiliaryRankKey
    : (member.auxiliary_rank_key || null);

  if (currentDepartment && currentDepartment !== departmentKey) {
    return {
      eligible: false,
      currentRank: currentRank || 'none',
      reason: `Member already belongs to the ${currentDepartment} department.`
    };
  }

  const requiredPreviousRank = targetIndex === ranks.length - 1
    ? null
    : ranks[targetIndex + 1].key;
  const eligible = requiredPreviousRank
    ? currentDepartment === departmentKey && currentRank === requiredPreviousRank
    : currentRank === null;

  return {
    eligible,
    departmentKey,
    currentDepartmentKey: currentDepartment,
    targetRankKey,
    currentRank: currentRank || 'none',
    requiredPreviousRank: requiredPreviousRank || 'none',
    reason: eligible
      ? null
      : requiredPreviousRank
        ? `Requires the immediately preceding rank: ${requiredPreviousRank}.`
        : 'The lowest department rank can only be assigned to a member not already in an auxiliary department.'
  };
}

async function checkPromotionEligibility(userId, targetRankKey, roleContext = null) {
  const member = await getMemberProgression(userId);
  if (!member) return { eligible: false, reason: 'Member record not found.' };

  const currentRanks = roleContext
    ? resolveMemberRanksFromRoleIds(roleContext, roleContext.memberRoleIds || [])
    : null;
  const mainRankKey = currentRanks ? (currentRanks.mainRankKey || 'none') : member.main_rank_key;
  const officerRankKey = currentRanks ? (currentRanks.officerRankKey || 'none') : (member.officer_rank_key || 'none');

  if (targetRankKey === 'battle_brother') {
    const eligible = mainRankKey === 'scout' && member.points >= 50;

    return {
      eligible,
      targetRankKey,
      currentRank: mainRankKey,
      requiredRank: 'scout',
      currentPoints: member.points,
      requiredPoints: 50,
      reason: eligible
        ? null
        : 'Requires Scout rank and at least 50 AAR Points.'
    };
  }

  const mainRequirements = {
    veteran: {
      currentRank: 'proven_warrior',
      points: 500,
      trialSystem: 'advanced',
      trialKeys: ['veteran']
    },
    bladeguard_veteran: {
      currentRank: 'veteran',
      points: 1250,
      trialSystem: 'advanced',
      trialKeys: ['bladeguard_chaos', 'bladeguard_tyranids']
    },
    sternguard_veteran: {
      currentRank: 'veteran',
      points: 1250,
      trialSystem: 'advanced',
      trialKeys: ['sternguard_chaos', 'sternguard_tyranids']
    }
  };

  const officerRequirements = {
    sergeant: {
      currentRank: 'none',
      requiredMainRanks: ['battle_brother', 'proven_warrior', 'veteran'],
      points: 250,
      trialKeys: ['sergeant']
    },
    veteran_sergeant: { currentRank: 'sergeant', points: 500, trialKeys: ['veteran_sergeant'] },
    lieutenant: { currentRank: 'veteran_sergeant', points: 1000, trialKeys: ['lieutenant'] },
    khan: {
      currentRank: 'lieutenant',
      points: 1500,
      trialKeys: ['khan_inferno', 'khan_decapitation', 'khan_fall_of_atreus', 'khan_vortex']
    }
  };

  const mainRule = mainRequirements[targetRankKey];
  const officerRule = officerRequirements[targetRankKey];
  if (!mainRule && !officerRule) {
    return { eligible: false, reason: 'This rank is not manually promotable.' };
  }

  const rule = mainRule || officerRule;
  const currentRank = mainRule || rule.requiredMainRank || rule.requiredMainRanks
    ? mainRankKey
    : officerRankKey;
  const rankEligible = rule.requiredMainRanks
    ? rule.requiredMainRanks.includes(mainRankKey)
    : rule.requiredMainRank
      ? mainRankKey === rule.requiredMainRank
      : currentRank === rule.currentRank;
  const pointsEligible = member.points >= rule.points;
  const trialSystem = mainRule ? rule.trialSystem : 'officer';
  const completedKeys = await getTrialKeys(userId, trialSystem);
  const trialsComplete = rule.trialKeys.every(key => completedKeys.has(key));

  return {
    eligible: rankEligible && pointsEligible && trialsComplete,
    targetRankKey,
    currentRank,
    requiredRank: rule.requiredMainRanks
      ? rule.requiredMainRanks.join(' / ')
      : rule.requiredMainRank || rule.currentRank,
    currentPoints: member.points,
    requiredPoints: rule.points,
    completedTrialKeys: [...completedKeys],
    requiredTrialKeys: rule.trialKeys,
    reason: rankEligible && pointsEligible && trialsComplete
      ? null
      : 'The member has not met every rank, AAR Points and approved Trial requirement.'
  };
}

module.exports = {
  ADVANCED_TRIAL_RULES,
  OFFICER_TRIAL_RULES,
  KESHIG_TRIAL_RULES,
  getMemberProgression,
  getTrialKeys,
  checkAdvancedTrialEligibility,
  checkOfficerTrialEligibility,
  checkKeshigTrialEligibility,
  checkKhanStratagemCompletion,
  checkPromotionEligibility,
  checkAuxiliaryPromotionEligibility
};
