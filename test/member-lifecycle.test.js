'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Events } = require('discord.js');
const { registerMemberLifecycle } = require('../src/discord/events/member-lifecycle');
const { getMemberIdsByRank } = require('../src/database/repositories/members');

test('member repository exports the rank lookup required by startup reconciliation', () => {
  assert.equal(typeof getMemberIdsByRank, 'function');
});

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


test('startup reconciliation fetches only the configured Chapter guild', async () => {
  const listeners = new Map();
  let chapterFetches = 0;
  let otherGuildFetches = 0;

  const chapterGuild = {
    id: 'chapter-guild',
    shardId: 0,
    memberCount: 3,
    members: {
      fetch: async () => {
        chapterFetches += 1;
        return new Map([['bot-user', { user: { bot: true } }]]);
      }
    }
  };
  const otherGuild = {
    id: 'other-guild',
    shardId: 0,
    memberCount: 1,
    members: {
      fetch: async () => {
        otherGuildFetches += 1;
        return new Map([['other-user', { user: { bot: false } }]]);
      }
    }
  };

  const guildCache = new Map([
    [chapterGuild.id, chapterGuild],
    [otherGuild.id, otherGuild]
  ]);
  const client = {
    guilds: {
      cache: guildCache,
      fetch: async id => guildCache.get(id)
    },
    on(event, callback) {
      listeners.set(event, callback);
    },
    once(event, callback) {
      listeners.set(event, callback);
    }
  };

  registerMemberLifecycle(client, {
    discord: { guildId: 'chapter-guild' },
    rankRoles: { neophyte: null }
  });

  await listeners.get(Events.ClientReady)(client);
  assert.equal(chapterFetches, 1);
  assert.equal(otherGuildFetches, 0);
});
