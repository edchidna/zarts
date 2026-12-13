'use strict';

const MAIN_RANK_ORDER = Object.freeze([
  'nco',
  'auxiliaryOfficer',
  'highOfficer',
  'administrator',
  'greatKhan'
]);

const HONOR_MANAGER_RANKS = Object.freeze([
  'highOfficer',
  'administrator',
  'greatKhan'
]);

const POINT_MANAGER_RANKS = Object.freeze([
  'nco',
  'auxiliaryOfficer',
  'highOfficer',
  'administrator',
  'greatKhan'
]);

function hasRole(member, roleId) {
  return Boolean(
    member &&
    roleId &&
    member.roles &&
    member.roles.cache &&
    member.roles.cache.has(roleId)
  );
}

function hasAnyConfiguredRole(member, roleIds) {
  return roleIds.some(roleId => hasRole(member, roleId));
}

function hasMainRankAtLeast(member, minimumRank, configuredRoles) {
  const minimumIndex = MAIN_RANK_ORDER.indexOf(minimumRank);
  if (minimumIndex < 0) throw new TypeError(`Unknown main rank: ${minimumRank}`);

  return MAIN_RANK_ORDER
    .slice(minimumIndex)
    .some(rankKey => hasRole(member, configuredRoles[rankKey]));
}

function isDiscordAdministrator(member) {
  return Boolean(member?.permissions?.has?.('Administrator'));
}

function isChapterAdministratorOrAbove(member, roles) {
  return isDiscordAdministrator(member) ||
    hasMainRankAtLeast(member, 'administrator', roles);
}

function isHighOfficerOrAbove(member, roles) {
  return isDiscordAdministrator(member) ||
    hasMainRankAtLeast(member, 'highOfficer', roles);
}

function isNcoOrAbove(member, roles) {
  return isDiscordAdministrator(member) ||
    hasMainRankAtLeast(member, 'nco', roles);
}

module.exports = {
  MAIN_RANK_ORDER,
  HONOR_MANAGER_RANKS,
  POINT_MANAGER_RANKS,
  hasRole,
  hasAnyConfiguredRole,
  hasMainRankAtLeast,
  isDiscordAdministrator,
  isChapterAdministratorOrAbove,
  isHighOfficerOrAbove,
  isNcoOrAbove
};
