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
  assert.ok(warnings.some(item => item.includes('Hunt challenge catalogue is empty')));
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
