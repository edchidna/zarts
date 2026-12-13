'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCommands } = require('../src/deploy-commands');
const {
  createPanel,
  createAarModal
} = require('../src/features/aar/discord');

test('all deployed slash commands serialize successfully', () => {
  const commands = buildCommands();
  const names = commands.map(command => command.name);

  assert.deepEqual(names, [
    'ping',
    'help',
    'aar-panel',
    'promotion',
    'honor',
    'double-aarpoints',
    'auditlog',
    'orduhistory'
  ]);
  for (const command of commands) {
    assert.equal(typeof command.name, 'string');
    assert.ok(command.name.length > 0);
  }
});

test('AAR panel and all submission modals serialize successfully', () => {
  const panel = createPanel();
  assert.doesNotThrow(() => panel.embeds[0].toJSON());
  assert.doesNotThrow(() => panel.components[0].toJSON());

  for (const [mode, difficulty] of [
    ['operations', 'Absolute'],
    ['stratagems', 'Substantial'],
    ['siege', 'Absolute'],
    ['pvp', null]
  ]) {
    const modal = createAarModal(mode, difficulty);
    assert.doesNotThrow(() => modal.toJSON());
  }
});
