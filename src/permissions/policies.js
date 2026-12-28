'use strict';

const { PermissionFlagsBits } = require('discord.js');

function hasRole(member, roleId) {
  return Boolean(roleId && member?.roles?.cache?.has(roleId));
}

function hasAnyRole(member, roleIds) {
  return roleIds.some(roleId => hasRole(member, roleId));
}

function createPermissionPolicy(config) {
  const role = config.roles;
  const mainHierarchy = [
    role.nco,
    role.auxiliaryOfficer,
    role.highOfficer,
    role.administrator,
    role.greatKhan
  ].filter(Boolean);

  const highOfficerAndAbove = [
    role.highOfficer,
    role.administrator,
    role.greatKhan
  ].filter(Boolean);

  const adminAndGreatKhan = [
    role.administrator,
    role.greatKhan
  ].filter(Boolean);

  const huntReviewRoles = [
    role.nco,
    role.auxiliaryOfficer,
    role.highOfficer,
    role.administrator,
    role.greatKhan
  ].filter(Boolean);

  function isAtLeast(member, minimumRoleId) {
    const minimumIndex = mainHierarchy.indexOf(minimumRoleId);
    if (minimumIndex < 0) return false;
    return mainHierarchy.slice(minimumIndex).some(id => hasRole(member, id));
  }

  const canReviewTrial = member =>
    Boolean(member?.permissions?.has?.(PermissionFlagsBits.Administrator)) ||
    hasAnyRole(member, [
      role.nco,
      role.highOfficer,
      role.administrator,
      role.greatKhan
    ].filter(Boolean));

  return Object.freeze({
    canUseHelp: () => true,
    canBypassTrialEligibility: member =>
      hasRole(member, role.greatKhan),
    canBypassAdvancedTrialEligibility: member =>
      hasAnyRole(member, [role.greatKhan, role.administrator].filter(Boolean)) ||
      member?.id === config.authorizedUsers.advancedTrialTester,
    canBypassKeshigTrialEligibility: member =>
      hasAnyRole(member, [role.greatKhan, role.administrator].filter(Boolean)) ||
      member?.id === config.authorizedUsers.advancedTrialTester,
    canManagePoints: member =>
      isAtLeast(member, role.nco),
    canPromote: member =>
      isAtLeast(member, role.nco),
    canManagePanels: member =>
      hasAnyRole(member, adminAndGreatKhan),
    canManageAudit: member =>
      hasAnyRole(member, adminAndGreatKhan),
    canManageHonorAwards: member =>
      hasAnyRole(member, highOfficerAndAbove),
    canViewHonorList: member =>
      hasAnyRole(member, highOfficerAndAbove),
    canViewOtherHonorHistory: member =>
      hasAnyRole(member, highOfficerAndAbove),
    canManageHonorSettings: member =>
      hasAnyRole(member, adminAndGreatKhan),
    canGivePuritySeal: member =>
      hasRole(member, config.auxiliaryAffiliationRoles?.chaplains),
    canReviewAar: canReviewTrial,
    canReviewHuntSafety: member =>
      hasAnyRole(member, huntReviewRoles),
    canResolveHuntRewardConflict: member =>
      hasAnyRole(member, highOfficerAndAbove),
    canActivateDoubleAar: member =>
      hasRole(member, role.greatKhan) ||
      member?.id === config.authorizedUsers.doubleAar,
    canReviewBattleLineTrial: member =>
      hasAnyRole(member, [role.nco, role.highOfficer].filter(Boolean)),
    canReviewVeteranEliteTrial: member =>
      hasAnyRole(member, [role.greatKhan, role.administrator].filter(Boolean)) ||
      member?.id === config.authorizedUsers.spearpointOfficer,
    canReviewNeophyteTrial: member =>
      isAtLeast(member, role.nco),
    canReviewKeshigTrial: member =>
      isAtLeast(member, role.nco),
    isMainChapterOfficer: member =>
      hasAnyRole(member, mainHierarchy)
  });
}

module.exports = { createPermissionPolicy, hasRole, hasAnyRole };
