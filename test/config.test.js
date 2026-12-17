'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig, loadDatabaseConfig } = require('../src/config/env');

const ENV_KEYS = [
  'DISCORD_TOKEN',
  'CLIENT_ID',
  'GUILD_ID',
  'TURSO_DATABASE_URL',
  'TURSO_AUTH_TOKEN',
  'ZARTS_TEST_MODE',
  'FIREFIST_BROTHERHOOD_ROLE_ID',
  'EAGLE_BROTHERHOOD_ROLE_ID',
  'WINDSPEAKER_BROTHERHOOD_ROLE_ID',
  'SPEARPOINT_BROTHERHOOD_ROLE_ID',
  'BROTHERHOOD_OF_THE_FORGE_ROLE_ID',
  'RECLUSIAM_OF_THE_STORM_ROLE_ID',
  'BROTHERHOOD_OF_THE_STORM_ROLE_ID',
  'APOTHECARION_OF_THE_KHAN_ROLE_ID',
  'PROMOTION_DECREE_TEMPLATE',
  'NEOPHYTE_GRADUATION_DECREE_TEMPLATE'
];

function withCleanEnvironment(callback) {
  const previous = Object.fromEntries(
    ENV_KEYS.map(key => [key, process.env[key]])
  );

  for (const key of ENV_KEYS) delete process.env[key];

  try {
    callback();
  } finally {
    for (const key of ENV_KEYS) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
}

test('configuration rejects missing required values', () => {
  withCleanEnvironment(() => {
    assert.throws(
      () => loadConfig(),
      /DISCORD_TOKEN, CLIENT_ID, GUILD_ID, TURSO_DATABASE_URL/
    );
  });
});

test('local libSQL file configuration does not require a remote auth token', () => {
  withCleanEnvironment(() => {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = '12345678901234567';
    process.env.GUILD_ID = '23456789012345678';
    process.env.TURSO_DATABASE_URL = 'file:./zarts-test.db';

    const config = loadConfig();

    assert.equal(config.database.url, 'file:./zarts-test.db');
    assert.equal(config.database.authToken, null);
    assert.equal(config.discord.clientId, '12345678901234567');
  });
});

test('confirmed White Scars channel and role IDs have safe defaults', () => {
  withCleanEnvironment(() => {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = '12345678901234567';
    process.env.GUILD_ID = '23456789012345678';
    process.env.TURSO_DATABASE_URL = 'file:./zarts-test.db';

    const config = loadConfig();
    assert.equal(config.channels.report, '1579904113100202105');
    assert.equal(config.channels.reportOverview, '1579904228086915182');
    assert.equal(config.channels.huntOverview, '1579904468990955580');
    assert.equal(config.channels.leaderboard, '1579913126353309837');
    assert.equal(config.channels.gatheringOfKhans, '1579891035788808344');
    assert.equal(config.channels.promotion, '1580023411583754280');
    assert.equal(config.roles.greatKhan, '1579797251847487619');
    assert.equal(config.roles.administrator, '1579909836118827219');
    assert.equal(config.roles.highOfficer, '1579804213670707282');
    assert.equal(config.roles.auxiliaryOfficer, '1580236337460551731');
    assert.equal(config.roles.nco, '1579804393467809873');
    assert.equal(config.rankRoles.windspeaker, '1579874768352575740');
    assert.equal(config.brotherhoodRoles.firefist, '1579874076745273535');
    assert.equal(config.brotherhoodRoles.eagle, '1580228956467236935');
    assert.equal(config.brotherhoodRoles.windspeaker, '1579874768352575740');
    assert.equal(config.brotherhoodRoles.spearpoint, null);
    assert.equal(config.auxiliaryAffiliationRoles.techmarines, '1580238155926478981');
    assert.equal(config.auxiliaryAffiliationRoles.chaplains, '1580238300537684129');
    assert.equal(config.auxiliaryAffiliationRoles.stormseers, '1580238615924183070');
    assert.equal(config.auxiliaryAffiliationRoles.emchis, '1580238773860704256');
    assert.deepEqual(config.auxiliaryRoles.techmarines, {
      masterOfTheForge: '1580239178405515408',
      forgeLord: '1580239240988467412',
      seniorTechmarine: '1580239299725762671',
      techmarine: '1580239376615477248',
      techAspirant: '1580239445200736367'
    });
    assert.deepEqual(config.auxiliaryRoles.stormseers, {
      masterOfLore: '1580240005639569468',
      highStormseer: '1580240068084502608',
      seniorStormseer: '1580240155766423593',
      stormseer: '1580240241615315036',
      stormAspirant: '1580240292135833630'
    });
    assert.deepEqual(config.auxiliaryRoles.chaplains, {
      voiceOfTheStorm: '1580240807812927648',
      reclusiarch: '1580240906055852063',
      seniorChaplain: '1580241056195420322',
      chaplain: '1580241200936652861',
      judiciar: '1580241255982698596'
    });
    assert.deepEqual(config.auxiliaryRoles.emchis, {
      chiefEmchi: '1580241831583682590',
      seniorEmchi: '1580241889699962940',
      emchi: '1580242009816305725',
      emchiAspirant: '1580242064476479579'
    });
    assert.ok(config.promotionDecreeTemplate.startsWith('**PROMOTION DECREE**'));
    assert.ok(config.promotionDecreeTemplate.includes('**Elevation to {{RANK}}**'));
    assert.ok(config.promotionDecreeTemplate.includes('{{SIGNER}} — *{{SIGNER_RANK}}*'));
    assert.ok(config.graduationDecreeTemplate.startsWith('**PROMOTION DECREE**'));
    assert.ok(config.graduationDecreeTemplate.includes('**Elevation to Scout of the Windspeaker Brotherhood**'));
    assert.ok(config.graduationDecreeTemplate.includes('***For Emperor and the Khan!***'));
  });
});

test('database-only configuration works without Discord credentials', () => {
  withCleanEnvironment(() => {
    process.env.TURSO_DATABASE_URL = 'file:./zarts-backup-test.db';
    const config = loadDatabaseConfig();
    assert.equal(config.url, 'file:./zarts-backup-test.db');
    assert.equal(config.authToken, null);
  });
});

test('remote Turso configuration requires an auth token', () => {
  withCleanEnvironment(() => {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = '12345678901234567';
    process.env.GUILD_ID = '23456789012345678';
    process.env.TURSO_DATABASE_URL = 'libsql://example.turso.io';

    assert.throws(() => loadConfig(), /TURSO_AUTH_TOKEN is required/);
  });
});

test('configuration rejects malformed Discord application and guild IDs', () => {
  withCleanEnvironment(() => {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = 'not-a-snowflake';
    process.env.GUILD_ID = '23456789012345678';
    process.env.TURSO_DATABASE_URL = 'file:./zarts-test.db';

    assert.throws(() => loadConfig(), /numeric Discord snowflake: CLIENT_ID/);
  });
});
