'use strict';

const { PermissionsBitField } = require('discord.js');

function hasRole(member, roleId) {
  return Boolean(roleId && member?.roles?.cache?.has(roleId));
}

function hasAnyRole(member, roleIds) {
  return roleIds.some(roleId => hasRole(member, roleId));
}

function hasAdministratorPermission(member) {
  return Boolean(member?.permissions?.has(PermissionsBitField.Flags.Administrator));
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

  return Object.freeze({
    canUseHelp: () => true,
    canManagePoints: member =>
      hasAdministratorPermission(member) || isAtLeast(member, role.nco),
    canPromote: member =>
      hasAdministratorPermission(member) || isAtLeast(member, role.nco),
    canManagePanels: member =>
      hasAdministratorPermission(member) || hasAnyRole(member, adminAndGreatKhan),
    canManageAudit: member =>
      hasAdministratorPermission(member) || hasAnyRole(member, adminAndGreatKhan),
    canManageHonorAwards: member =>
      hasAdministratorPermission(member) || hasAnyRole(member, highOfficerAndAbove),
    canManageHonorSettings: member =>
      hasAdministratorPermission(member) || hasAnyRole(member, adminAndGreatKhan),
    canReviewHuntSafety: member =>
      hasAdministratorPermission(member) || hasAnyRole(member, huntReviewRoles),
    canResolveHuntRewardConflict: member =>
      hasAdministratorPermission(member) || hasAnyRole(member, highOfficerAndAbove),
    canActivateDoubleAar: member =>
      hasRole(member, role.greatKhan) ||
      member?.id === config.authorizedUsers.doubleAar,
    canReviewBattleLineTrial: member =>
      hasAdministratorPermission(member) ||
      hasAnyRole(member, [role.nco, role.highOfficer].filter(Boolean)),
    canReviewVeteranEliteTrial: member =>
      hasAdministratorPermission(member) ||
      hasAnyRole(member, [
        role.greatKhan,
        role.administrator,
        config.roles.spearpointOfficer
      ].filter(Boolean)),
    canReviewNeophyteTrial: member =>
      hasAdministratorPermission(member) ||
      hasAnyRole(member, [
        role.highOfficer,
        role.auxiliaryOfficer,
        role.administrator,
        role.greatKhan
      ].filter(Boolean)),
    isMainChapterOfficer: member =>
      hasAdministratorPermission(member) ||
      hasAnyRole(member, mainHierarchy)
  });
}

module.exports = { createPermissionPolicy, hasRole, hasAnyRole };
