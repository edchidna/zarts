'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { Events } = require('discord.js');
const { registerRankRoleSync } = require('../src/features/ranks/role-sync');
const { registerRoleActionSync } = require('../src/features/ranks/role-actions');
const { registerGraduationDecreeRecovery } = require('../src/features/neophyte-trials/decree');
const { registerPromotionDecreeRecovery } = require('../src/features/promotions/decree');

test('startup recovery handlers subscribe to the current Discord.js lifecycle events', () => {
  const onceEvents = [];
  const onEvents = [];
  const client = {
    once(event) { onceEvents.push(event); },
    on(event) { onEvents.push(event); }
  };
  const config = { discord: { guildId: 'test-guild' } };

  registerRankRoleSync(client, config);
  registerRoleActionSync(client, config);
  registerGraduationDecreeRecovery(client, config);
  registerPromotionDecreeRecovery(client, config);

  assert.equal(onceEvents.length, 4);
  assert.ok(onceEvents.every(event => event === Events.ClientReady));
  assert.ok(onEvents.includes(Events.ShardResume));
  assert.equal(onceEvents.includes('ready'), false);
  assert.equal(onEvents.includes('shardResume'), true);
});
