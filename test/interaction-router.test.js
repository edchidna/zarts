'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { Events } = require('discord.js');
const { registerInteractionHandler } = require('../src/discord/interaction-router');

test('uses one Discord interaction listener for all registered handlers', async () => {
  const client = new EventEmitter();
  const calls = [];
  let finish;
  const completed = new Promise(resolve => {
    finish = resolve;
  });

  registerInteractionHandler(client, async interaction => {
    calls.push('first:' + interaction.id);
  });
  registerInteractionHandler(client, async interaction => {
    calls.push('second:' + interaction.id);
    finish();
  });

  assert.equal(client.listenerCount(Events.InteractionCreate), 1);

  client.emit(Events.InteractionCreate, { id: 'test-interaction' });
  await completed;

  assert.deepEqual(calls, [
    'first:test-interaction',
    'second:test-interaction'
  ]);
});
