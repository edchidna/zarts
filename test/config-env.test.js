'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config/env');

test('loadConfig accepts valid numeric Discord application and guild IDs', () => {
  const names = [
    'DISCORD_TOKEN',
    'CLIENT_ID',
    'GUILD_ID',
    'TURSO_DATABASE_URL',
    'TURSO_AUTH_TOKEN',
    'MECHANICUS_ROLE_ID',
    'RECLUSIAM_ROLE_ID',
    'LIBRARIUS_ROLE_ID',
    'APOTHECARION_ROLE_ID',
    'IRON_KHAN_ROLE_ID',
    'CHIEF_STORMSEER_ROLE_ID'
  ];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));

  try {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = '12345678901234567';
    process.env.GUILD_ID = '23456789012345678';
    process.env.TURSO_DATABASE_URL = 'file::memory:';
    delete process.env.TURSO_AUTH_TOKEN;
    process.env.MECHANICUS_ROLE_ID = '1580238155926478981';
    process.env.RECLUSIAM_ROLE_ID = '1580238300537684129';
    process.env.LIBRARIUS_ROLE_ID = '1580238615924183070';
    process.env.APOTHECARION_ROLE_ID = '1580238773860704256';
    process.env.IRON_KHAN_ROLE_ID = '1580239178405515408';
    process.env.CHIEF_STORMSEER_ROLE_ID = '1580240005639569468';

    const config = loadConfig();
    assert.equal(config.discord.clientId, '12345678901234567');
    assert.equal(config.discord.guildId, '23456789012345678');
    assert.equal(config.channels.auditReminder, '1588964673594728720');
    assert.equal(config.auxiliaryAffiliationRoles.techmarines, '1580238155926478981');
    assert.equal(config.auxiliaryAffiliationRoles.chaplains, '1580238300537684129');
    assert.equal(config.auxiliaryAffiliationRoles.stormseers, '1580238615924183070');
    assert.equal(config.auxiliaryAffiliationRoles.emchis, '1580238773860704256');
    assert.equal(config.auxiliaryRoles.techmarines.masterOfTheForge, '1580239178405515408');
    assert.equal(config.auxiliaryRoles.stormseers.masterOfLore, '1580240005639569468');
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test('loadConfig rejects malformed Discord application and guild IDs', () => {
  const names = ['DISCORD_TOKEN', 'CLIENT_ID', 'GUILD_ID', 'TURSO_DATABASE_URL'];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));

  try {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = 'not-a-discord-id';
    process.env.GUILD_ID = '23456789012345678';
    process.env.TURSO_DATABASE_URL = 'file::memory:';

    assert.throws(() => loadConfig(), /CLIENT_ID/);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});

test('test mode keeps the configured Zarts Discord channels while using test-mode permissions', () => {
  const names = [
    'DISCORD_TOKEN', 'CLIENT_ID', 'GUILD_ID', 'TURSO_DATABASE_URL',
    'ZARTS_TEST_MODE', 'REPORT_CHANNEL_ID', 'REPORT_OVERVIEW_CHANNEL_ID',
    'LEADERBOARD_CHANNEL_ID', 'HUNT_REVIEW_CHANNEL_ID', 'HUNT_OVERVIEW_CHANNEL_ID',
    'NCO_REVIEW_CHANNEL_ID', 'NEOPHYTE_TRIAL_PANEL_CHANNEL_ID',
    'NEOPHYTE_TRIAL_REVIEW_CHANNEL_ID', 'ADVANCED_TRIAL_PANEL_CHANNEL_ID',
    'ADVANCED_TRIAL_REVIEW_CHANNEL_ID', 'GATHERING_OF_KHANS_CHANNEL_ID',
    'AUDIT_REMINDER_CHANNEL_ID', 'PROMOTION_CHANNEL_ID', 'TEST_REPORT_CHANNEL_ID', 'TEST_REPORT_OVERVIEW_CHANNEL_ID',
    'TEST_LEADERBOARD_CHANNEL_ID', 'TEST_HUNT_REVIEW_CHANNEL_ID'
  ];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));

  try {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = '12345678901234567';
    process.env.GUILD_ID = '23456789012345678';
    process.env.TURSO_DATABASE_URL = 'file::memory:';
    process.env.ZARTS_TEST_MODE = 'true';
    process.env.REPORT_CHANNEL_ID = '34567890123456789';
    process.env.REPORT_OVERVIEW_CHANNEL_ID = '45678901234567890';
    process.env.LEADERBOARD_CHANNEL_ID = '56789012345678901';
    process.env.HUNT_REVIEW_CHANNEL_ID = '67890123456789012';
    process.env.HUNT_OVERVIEW_CHANNEL_ID = '78901234567890123';
    process.env.NCO_REVIEW_CHANNEL_ID = '89012345678901234';
    process.env.NEOPHYTE_TRIAL_PANEL_CHANNEL_ID = '90123456789012345';
    process.env.NEOPHYTE_TRIAL_REVIEW_CHANNEL_ID = '90123456789012346';
    process.env.ADVANCED_TRIAL_PANEL_CHANNEL_ID = '90123456789012347';
    process.env.ADVANCED_TRIAL_REVIEW_CHANNEL_ID = '90123456789012348';
    process.env.GATHERING_OF_KHANS_CHANNEL_ID = '90123456789012349';
    process.env.AUDIT_REMINDER_CHANNEL_ID = '90123456789012351';
    process.env.PROMOTION_CHANNEL_ID = '90123456789012350';
    process.env.TEST_REPORT_CHANNEL_ID = '11111111111111111';
    process.env.TEST_REPORT_OVERVIEW_CHANNEL_ID = '22222222222222222';
    process.env.TEST_LEADERBOARD_CHANNEL_ID = '33333333333333333';
    process.env.TEST_HUNT_REVIEW_CHANNEL_ID = '44444444444444444';
    delete process.env.SPEARPOINT_OFFICER_USER_ID;
    delete process.env.DOUBLE_AAR_AUTHORIZED_USER_ID;

    const config = loadConfig();
    assert.equal(config.testMode, true);
    assert.equal(config.channels.report, '34567890123456789');
    assert.equal(config.channels.reportOverview, '45678901234567890');
    assert.equal(config.channels.aarReview, '45678901234567890');
    assert.equal(config.channels.leaderboard, '56789012345678901');
    assert.equal(config.channels.huntReview, '67890123456789012');
    assert.equal(config.channels.huntOverview, '78901234567890123');
    assert.equal(config.channels.ncoReview, '89012345678901234');
    assert.equal(config.channels.neophyteTrialPanel, '90123456789012345');
    assert.equal(config.channels.neophyteTrialReview, '90123456789012346');
    assert.equal(config.channels.advancedTrialPanel, '90123456789012347');
    assert.equal(config.channels.advancedTrialReview, '90123456789012348');
    assert.equal(config.channels.gatheringOfKhans, '90123456789012349');
    assert.equal(config.channels.auditReminder, '90123456789012351');
    assert.equal(config.channels.promotion, '90123456789012350');
    assert.equal(config.authorizedUsers.spearpointOfficer, null);
    assert.equal(config.authorizedUsers.doubleAar, null);
  } finally {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  }
});
