'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getConfigurationWarnings } = require('../src/config/validate');

test('configuration warnings identify missing review channels and unconfigured content', () => {
  const warnings = getConfigurationWarnings({
    channels: {
      ncoReview: 'nco-review',
      leaderboard: 'leaderboard'
    },
    brotherhoodRoles: {},
    auxiliaryAffiliationRoles: {},
    auxiliaryRoles: {},
    promotionDecreeTemplate: ''
  });

  assert.ok(warnings.some(item => item.includes('AAR Review channel is not configured')));
  assert.ok(warnings.some(item => item.includes('Hunt Review channel is not configured')));
  assert.ok(warnings.some(item => item.includes('Neophyte Trial panel channel is not configured')));
  assert.ok(warnings.some(item => item.includes('Spearpoint Brotherhood role is not configured')));
  assert.ok(warnings.some(item => item.includes('Promotion decree template is not configured')));
  assert.equal(warnings.some(item => item.includes('Hunt challenge catalogue is empty')), false);
});

test('configuration warnings clear when required channel and auxiliary roles are supplied', () => {
  const config = {
    channels: {
      aarReview: 'aar-review',
      huntReview: 'hunt-review',
      neophyteTrialPanel: 'neophyte-panel',
      neophyteTrialReview: 'neophyte-review',
      advancedTrialPanel: 'advanced-panel',
      advancedTrialReview: 'advanced-review',
      ncoReview: 'nco-review',
      leaderboard: 'leaderboard'
    },
    brotherhoodRoles: { spearpoint: 'spearpoint-role' },
    auxiliaryAffiliationRoles: {
      techmarines: 'forge-affiliation',
      chaplains: 'chaplain-affiliation',
      stormseers: 'stormseer-affiliation',
      emchis: 'emchi-affiliation'
    },
    auxiliaryRoles: {
      techmarines: { masterOfTheForge: 'master-role' }
    },
    promotionDecreeTemplate: 'approved promotion decree'
  };

  const warnings = getConfigurationWarnings(config);
  assert.equal(warnings.some(item => item.includes('AAR Review channel')), false);
  assert.equal(warnings.some(item => item.includes('Spearpoint Brotherhood role')), false);
  assert.equal(warnings.some(item => item.includes('Auxiliary rank role')), false);
});

test('configuration warnings flag malformed optional Discord IDs', () => {
  const warnings = getConfigurationWarnings({
    channels: {
      aarReview: 'not-a-snowflake',
      huntReview: '23456789012345678',
      neophyteTrialPanel: '34567890123456789',
      neophyteTrialReview: '45678901234567890',
      advancedTrialPanel: '56789012345678901',
      advancedTrialReview: '67890123456789012',
      ncoReview: '78901234567890123',
      leaderboard: '89012345678901234'
    },
    roles: {},
    rankRoles: {},
    brotherhoodRoles: { spearpoint: '90123456789012345' },
    auxiliaryAffiliationRoles: {
      techmarines: '90123456789012346',
      chaplains: '90123456789012347',
      stormseers: '90123456789012348',
      emchis: '90123456789012349'
    },
    auxiliaryRoles: {},
    authorizedUsers: {},
    huntRewardRoles: {},
    promotionDecreeTemplate: 'approved template'
  });

  assert.ok(warnings.some(item => item.includes('channels.aarReview is not a valid Discord snowflake ID')));
});

test('configuration warnings accept valid Discord snowflake IDs', () => {
  const validId = '12345678901234567';
  const config = {
    channels: {
      aarReview: validId,
      huntReview: validId,
      neophyteTrialPanel: validId,
      neophyteTrialReview: validId,
      advancedTrialPanel: validId,
      advancedTrialReview: validId,
      ncoReview: validId,
      leaderboard: validId
    },
    roles: { nco: validId },
    rankRoles: { neophyte: validId },
    brotherhoodRoles: { spearpoint: validId },
    auxiliaryAffiliationRoles: {
      techmarines: validId,
      chaplains: validId,
      stormseers: validId,
      emchis: validId
    },
    auxiliaryRoles: { techmarines: { masterOfTheForge: validId } },
    authorizedUsers: { doubleAar: validId },
    huntRewardRoles: {},
    promotionDecreeTemplate: 'approved template'
  };

  const warnings = getConfigurationWarnings(config);
  assert.equal(warnings.some(item => item.includes('not a valid Discord snowflake ID')), false);
});
