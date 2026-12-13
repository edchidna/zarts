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
    'TURSO_AUTH_TOKEN'
  ];
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));

  try {
    process.env.DISCORD_TOKEN = 'test-token';
    process.env.CLIENT_ID = '12345678901234567';
    process.env.GUILD_ID = '23456789012345678';
    process.env.TURSO_DATABASE_URL = 'file::memory:';
    delete process.env.TURSO_AUTH_TOKEN;

    const config = loadConfig();
    assert.equal(config.discord.clientId, '12345678901234567');
    assert.equal(config.discord.guildId, '23456789012345678');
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
