'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildCommands } = require('../src/deploy-commands');
const {
  createPanel,
  createAarModal
} = require('../src/features/aar/discord');
const {
  createNeophytePanel,
  createAdvancedPanel,
  createTrialModal
} = require('../src/features/trials/discord');

test('all deployed slash commands serialize successfully', () => {
  const commands = buildCommands();
  const names = commands.map(command => command.name);

  assert.deepEqual(names, [
    'ping',
    'help',
    'aar-panel',
    'aarpoint',
    'promotion',
    'neophyte-trials-panel',
    'advanced-trials-panel',
    'orduhistory',
    'honor',
    'hunt-reward',
    'double-aarpoints',
    'auditlog'
  ]);
  const promotionCommand = commands.find(command => command.name === 'promotion');
  assert.ok(promotionCommand);
  const mainPromotion = promotionCommand.options.find(option => option.name === 'main');
  const officerPromotion = promotionCommand.options.find(option => option.name === 'officer');
  const auxiliaryPromotion = promotionCommand.options.find(option => option.name === 'auxiliary');
  assert.ok(mainPromotion.options.find(option => option.name === 'brotherhood')?.autocomplete);
  assert.ok(mainPromotion.options.find(option => option.name === 'rank')?.choices.some(choice => choice.value === 'battle_brother'));
  assert.ok(officerPromotion.options.find(option => option.name === 'brotherhood')?.autocomplete);
  assert.ok(auxiliaryPromotion.options.find(option => option.name === 'rank')?.autocomplete);
  assert.ok(auxiliaryPromotion.options.find(option => option.name === 'affiliation')?.autocomplete);

  const aarPointCommand = commands.find(command => command.name === 'aarpoint');
  assert.ok(aarPointCommand);
  assert.deepEqual(aarPointCommand.options.map(option => option.name), ['add', 'deduct']);
  for (const command of commands) {
    assert.equal(typeof command.name, 'string');
    assert.ok(command.name.length > 0);
  }
});

test('Neophyte, Advanced and Officer Trial panels and modals serialize successfully', () => {
  assert.doesNotThrow(() => createNeophytePanel().embeds[0].toJSON());
  assert.doesNotThrow(() => createNeophytePanel().components[0].toJSON());
  assert.doesNotThrow(() => createAdvancedPanel().components[0].toJSON());

  const trialForms = [
    ['neophyte', 'trial_1'],
    ['advanced', 'veteran'],
    ['advanced', 'bladeguard_chaos', 'chaos'],
    ['advanced', 'sternguard_tyranids', 'tyranids'],
    ['officer', 'sergeant'],
    ['officer', 'veteran_sergeant'],
    ['officer', 'lieutenant'],
    ['officer', 'khan_inferno']
  ];

  for (const args of trialForms) {
    assert.doesNotThrow(() => createTrialModal(...args).toJSON());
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
