'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Events } = require('discord.js');
const { registerMemberLifecycle } = require('../src/discord/events/member-lifecycle');

test('gateway resume checks only guilds on the resumed shard', async () => {
  const listeners = new Map();
  let fetchCount = 0;

  const guild = {
    id: 'guild-1',
    shardId: 2,
    memberCount: 5,
    members: {
      fetch: async () => {
        fetchCount += 1;
        // An incomplete result must not be treated as proof of departures.
        return new Map([['bot-user', { user: { bot: true } }]]);
      }
    }
  };

  const client = {
    guilds: { cache: new Map([[guild.id, guild]]) },
    on(event, callback) {
      listeners.set(event, callback);
    },
    once(event, callback) {
      listeners.set(event, callback);
    }
  };

  registerMemberLifecycle(client, {
    discord: { guildId: 'guild-1' },
    rankRoles: { neophyte: 'neophyte-role' }
  });

  const resumeHandler = listeners.get(Events.ShardResume);
  assert.equal(typeof resumeHandler, 'function');

  await resumeHandler(1);
  assert.equal(fetchCount, 0);

  await resumeHandler(2);
  assert.equal(fetchCount, 1);
  const reconciliation = await client.waitForMemberReconciliation('guild-1');
  assert.equal(reconciliation.status, 'incomplete');
});
