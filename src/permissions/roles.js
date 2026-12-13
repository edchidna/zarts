'use strict';

const MAIN_HIERARCHY = Object.freeze([
  'greatKhan',
  'administrator',
  'highOfficer',
  'auxiliaryOfficer',
  'nco'
]);

const AUTHORITY_GROUPS = Object.freeze({
  ncoAndAbove: Object.freeze([...MAIN_HIERARCHY]),
  highOfficerAndAbove: Object.freeze([
    'greatKhan',
    'administrator',
    'highOfficer'
  ]),
  administratorAndGreatKhan: Object.freeze([
    'greatKhan',
    'administrator'
  ])
});

function hasAnyRole(member, configuredRoles, roleKeys) {
  if (!member || !member.roles || !member.roles.cache) return false;

  return roleKeys.some(key => {
    const roleId = configuredRoles[key];
    return Boolean(roleId && member.roles.cache.has(roleId));
  });
}

function isGreatKhan(member, configuredRoles) {
  return hasAnyRole(member, configuredRoles, ['greatKhan']);
}

function isAdministratorOrGreatKhan(member, configuredRoles) {
  return hasAnyRole(
    member,
    configuredRoles,
    AUTHORITY_GROUPS.administratorAndGreatKhan
  );
}

function isNcoOrAbove(member, configuredRoles) {
  return hasAnyRole(
    member,
    configuredRoles,
    AUTHORITY_GROUPS.ncoAndAbove
  );
}

function isHighOfficerOrAbove(member, configuredRoles) {
  return hasAnyRole(
    member,
    configuredRoles,
    AUTHORITY_GROUPS.highOfficerAndAbove
  );
}

module.exports = {
  MAIN_HIERARCHY,
  AUTHORITY_GROUPS,
  hasAnyRole,
  isGreatKhan,
  isAdministratorOrGreatKhan,
  isNcoOrAbove,
  isHighOfficerOrAbove
};
