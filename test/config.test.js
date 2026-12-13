'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadConfig } = require('../src/config/env');

const ENV_KEYS = [
  'DISCORD_TOKEN',
  'CLIENT_ID',
  'GUILD_ID',
  'TURSO_DATABASE_URL',
  'TURSO_AUTH_TOKEN'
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
    process.env.CLIENT_ID = '123';
    process.env.GUILD_ID = '456';
    process.env.TURSO_DATABASE_URL = 'file:./zarts-test.db';

    const config = loadConfig();

    assert.equal(config.database.url, 'file:./zarts-test.db');
    assert.equal(config.database.authToken, null);
    assert.equal(config.discord.clientId, '123');
  });
});

test('remote Turso configuration requires an auth token', () => {
  withCleanEnvironment(() => {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = '123';
    process.env.GUILD_ID = '456';
    process.env.TURSO_DATABASE_URL = 'libsql://example.turso.io';

    assert.throws(() => loadConfig(), /TURSO_AUTH_TOKEN is required/);
  });
});
