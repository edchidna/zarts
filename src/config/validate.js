'use strict';

const { HUNT_CHALLENGES } = require('../features/hunts/catalogue');

const REQUIRED_CHANNELS = Object.freeze([
  ['aarReview', 'AAR Review'],
  ['huntReview', 'Hunt Review'],
  ['neophyteTrialPanel', 'Neophyte Trial panel'],
  ['neophyteTrialReview', 'Neophyte Trial review'],
  ['advancedTrialPanel', 'Advanced Trial panel'],
  ['advancedTrialReview', 'Advanced Trial review']
]);

const REQUIRED_AUXILIARY_ROLE_PATHS = Object.freeze([
  ['auxiliaryAffiliationRoles.techmarines', 'Brotherhood of the Forge affiliation'],
  ['auxiliaryAffiliationRoles.chaplains', 'Reclusiam of the Storm affiliation'],
  ['auxiliaryAffiliationRoles.stormseers', 'Brotherhood of the Storm affiliation'],
  ['auxiliaryAffiliationRoles.emchis', 'Apothecarion of the Khan affiliation']
]);

function readPath(object, path) {
  return path.split('.').reduce((value, key) => value?.[key], object);
}

function collectConfiguredIds(value, path, output) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      collectConfiguredIds(child, `${path}.${key}`, output);
    }
    return;
  }

  if (value !== null && value !== undefined && value !== '') {
    output.push({ path, value: String(value) });
  }
}

function getConfigurationWarnings(config) {
  const warnings = [];

  for (const [key, label] of REQUIRED_CHANNELS) {
    if (!config.channels?.[key]) {
      warnings.push(`${label} channel is not configured.`);
    }
  }

  if (!config.channels?.ncoReview) {
    warnings.push('NCO Review channel is not configured; Hunt safety alerts cannot be delivered.');
  }

  if (!config.channels?.leaderboard) {
    warnings.push('Leaderboard channel is not configured.');
  }

  if (!config.brotherhoodRoles?.spearpoint) {
    warnings.push('Spearpoint Brotherhood role is not configured; promotions requiring that affiliation will be blocked.');
  }

  for (const [path, label] of REQUIRED_AUXILIARY_ROLE_PATHS) {
    if (!readPath(config, path)) {
      warnings.push(`${label} role is not configured.`);
    }
  }

  for (const [departmentKey, departmentRoles] of Object.entries(config.auxiliaryRoles || {})) {
    for (const [rankKey, roleId] of Object.entries(departmentRoles || {})) {
      if (!roleId) {
        warnings.push(`Auxiliary rank role is not configured: ${departmentKey}.${rankKey}.`);
      }
    }
  }

  if (!config.promotionDecreeTemplate?.trim()) {
    warnings.push('Promotion decree template is not configured; promotion records will be saved but announcements will remain pending.');
  }

  if (HUNT_CHALLENGES.length === 0) {
    warnings.push('Hunt challenge catalogue is empty; no Hunt challenge can currently be submitted.');
  } else {
    for (const challenge of HUNT_CHALLENGES) {
      if (challenge.rewardRoleEnv && !config.huntRewardRoles?.[challenge.key]) {
        warnings.push(`Hunt reward role is not configured for ${challenge.name}.`);
      }
    }
  }

  const configuredIds = [];
  for (const key of [
    'channels',
    'roles',
    'rankRoles',
    'brotherhoodRoles',
    'auxiliaryAffiliationRoles',
    'auxiliaryRoles',
    'authorizedUsers',
    'huntRewardRoles'
  ]) {
    collectConfiguredIds(config[key], key, configuredIds);
  }

  for (const item of configuredIds) {
    if (!/^\\d{17,20}$/.test(item.value)) {
      warnings.push(`${item.path} is not a valid Discord snowflake ID.`);
    }
  }

  return [...new Set(warnings)];
}

function logConfigurationWarnings(config, logger = console) {
  const warnings = getConfigurationWarnings(config);
  for (const warning of warnings) {
    logger.warn(`[Zarts configuration] ${warning}`);
  }
  return warnings;
}

module.exports = {
  REQUIRED_CHANNELS,
  getConfigurationWarnings,
  logConfigurationWarnings
};
