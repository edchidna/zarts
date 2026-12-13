'use strict';

const { execute } = require('../../database/client');
const { getMemberAarPoints } = require('../../database/repositories/points');
const { AUXILIARY_DEPARTMENTS } = require('../ranks/ranks');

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
    requiredMainRank: 'battle_brother',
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

  const hasRequiredRank = member.main_rank_key === rule.requiredMainRank;
  const roleId = rankRoles?.[rule.requiredRoleKey];
  const hasRequiredRole = !roleId || memberRoleIds.includes(roleId);
  const eligible = member.points >= rule.requiredPoints && hasRequiredRank && hasRequiredRole;

  return {
    eligible,
    trialKey,
    trialName: rule.label,
    requiredRank: rule.requiredMainRank,
    currentRank: member.main_rank_key,
    requiredPoints: rule.requiredPoints,
    currentPoints: member.points,
    reason: eligible
      ? null
      : `Requires ${rule.requiredMainRank.replaceAll('_', ' ')} and ${rule.requiredPoints} AAR Points.`
  };
}

async function checkOfficerTrialEligibility(userId, trialKey) {
  const rule = OFFICER_TRIAL_RULES[trialKey];
  if (!rule) return { eligible: false, reason: 'Unknown Officer Trial.' };

  const member = await getMemberProgression(userId);
  if (!member) return { eligible: false, reason: 'Member record not found.' };

  const rankEligible = rule.requiredMainRank
    ? member.main_rank_key === rule.requiredMainRank
    : member.officer_rank_key === rule.requiredOfficerRank;

  const eligible = rankEligible && member.points >= rule.requiredPoints;
  return {
    eligible,
    trialKey,
    trialName: rule.label,
    requiredRank: rule.requiredMainRank || rule.requiredOfficerRank,
    currentRank: rule.requiredMainRank ? member.main_rank_key : (member.officer_rank_key || 'none'),
    requiredPoints: rule.requiredPoints,
    currentPoints: member.points,
    reason: eligible
      ? null
      : `Requires ${rule.requiredMainRank || rule.requiredOfficerRank} rank and ${rule.requiredPoints} AAR Points.`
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

async function checkAuxiliaryPromotionEligibility(userId, departmentKey, targetRankKey) {
  const ranks = AUXILIARY_DEPARTMENTS[departmentKey];
  if (!ranks) return { eligible: false, reason: 'Unknown auxiliary department.' };

  const targetIndex = ranks.findIndex(rank => rank.key === targetRankKey);
  if (targetIndex < 0) return { eligible: false, reason: 'Unknown auxiliary rank.' };

  const member = await getMemberProgression(userId);
  if (!member) return { eligible: false, reason: 'Member record not found.' };

  if (
    member.auxiliary_department_key &&
    member.auxiliary_department_key !== departmentKey
  ) {
    return {
      eligible: false,
      reason: `Member already belongs to the ${member.auxiliary_department_key} department.`
    };
  }

  const requiredPreviousRank = targetIndex === ranks.length - 1
    ? null
    : ranks[targetIndex + 1].key;
  const currentRank = member.auxiliary_rank_key || null;
  const eligible = requiredPreviousRank
    ? member.auxiliary_department_key === departmentKey && currentRank === requiredPreviousRank
    : currentRank === null;

  return {
    eligible,
    departmentKey,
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

async function checkPromotionEligibility(userId, targetRankKey) {
  const member = await getMemberProgression(userId);
  if (!member) return { eligible: false, reason: 'Member record not found.' };

  if (targetRankKey === 'battle_brother') {
    const eligibilityResult = await execute({
      sql: `SELECT qualifying_report_id, eligible_at
            FROM promotion_eligibility
            WHERE user_id = ? AND rank_key = 'battle_brother'`,
      args: [userId]
    });
    const eligibilityRecord = eligibilityResult.rows[0] || null;
    const eligible =
      member.main_rank_key === 'scout' &&
      member.points >= 50 &&
      Boolean(eligibilityRecord);

    return {
      eligible,
      targetRankKey,
      currentRank: member.main_rank_key,
      requiredRank: 'scout',
      currentPoints: member.points,
      requiredPoints: 50,
      qualifyingReportId: eligibilityRecord
        ? Number(eligibilityRecord.qualifying_report_id)
        : null,
      reason: eligible
        ? null
        : 'Requires Scout rank, at least 50 AAR Points, and an approved Lethal or Absolute Operations report after reaching the threshold.'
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
    sergeant: { currentRank: 'none', requiredMainRank: 'battle_brother', points: 250, trialKeys: ['sergeant'] },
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
  const currentRank = mainRule
    ? member.main_rank_key
    : rule.requiredMainRank
      ? member.main_rank_key
      : (member.officer_rank_key || 'none');
  const rankEligible = rule.requiredMainRank
    ? member.main_rank_key === rule.requiredMainRank
    : currentRank === rule.currentRank;
  const pointsEligible = member.points >= rule.points;
  const trialSystem = mainRule ? rule.trialSystem : 'officer';
  const completedKeys = await getTrialKeys(userId, trialSystem);
  const trialsComplete = rule.trialKeys.every(key => completedKeys.has(key));

  return {
    eligible: rankEligible && pointsEligible && trialsComplete,
    targetRankKey,
    currentRank,
    requiredRank: rule.requiredMainRank || rule.currentRank,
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
  getMemberProgression,
  getTrialKeys,
  checkAdvancedTrialEligibility,
  checkOfficerTrialEligibility,
  checkKhanStratagemCompletion,
  checkPromotionEligibility,
  checkAuxiliaryPromotionEligibility
};
