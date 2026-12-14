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
  createOfficerPanel,
  createTrialModal
} = require('../src/features/trials/discord');
const { createHuntModal } = require('../src/features/hunts/discord');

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
    'officer-trials-panel',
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

test('Neophyte panel uses one button and its modal matches the Servitor form', () => {
  const panel = createNeophytePanel();
  assert.doesNotThrow(() => panel.embeds[0].toJSON());
  const row = panel.components[0].toJSON();
  assert.equal(row.components.length, 1);
  assert.equal(row.components[0].custom_id, 'zarts_neophyte_trial');
  assert.equal(row.components[0].label, 'Neophyte Trial');

  const modal = createTrialModal('neophyte', 'select').toJSON();
  assert.deepEqual(
    modal.components.map(item => item.component.custom_id),
    ['trial_completers', 'trial_selection', 'trial_brotherhood_members', 'trial_evidence']
  );
  assert.deepEqual(
    modal.components.map(item => item.label),
    ['Trial Completers', 'Trial Selection', 'Brotherhood Members', 'Upload Evidence']
  );
});

test('Advanced panel has exactly three buttons and Officer Trials has a separate panel', () => {
  const advanced = createAdvancedPanel();
  const advancedRow = advanced.components[0].toJSON();
  assert.equal(advancedRow.components.length, 3);
  assert.deepEqual(
    advancedRow.components.map(component => component.custom_id),
    ['zarts_advanced_veteran', 'zarts_advanced_bladeguard', 'zarts_advanced_sternguard']
  );

  const officer = createOfficerPanel();
  const officerRow = officer.components[0].toJSON();
  assert.equal(officerRow.components.length, 1);
  assert.equal(officerRow.components[0].custom_id, 'zarts_officer_trials');
});

test('Advanced and Officer Trial modals serialize with the agreed fields', () => {
  const trialForms = [
    ['neophyte', 'select'],
    ['advanced', 'veteran'],
    ['advanced', 'bladeguard_chaos', 'chaos'],
    ['advanced', 'sternguard_tyranids', 'tyranids'],
    ['officer', 'sergeant', 'Inferno'],
    ['officer', 'veteran_sergeant'],
    ['officer', 'lieutenant'],
    ['officer', 'khan_inferno']
  ];

  for (const args of trialForms) {
    assert.doesNotThrow(() => createTrialModal(...args).toJSON());
  }

  const bladeguardFields = createTrialModal('advanced', 'bladeguard_chaos', 'chaos')
    .toJSON().components.map(item => item.component.custom_id);
  assert.deepEqual(bladeguardFields, [
    'trial_damage',
    'trial_gene_seed',
    'trial_armoury_data',
    'trial_squad',
    'trial_evidence'
  ]);

  const sergeantFields = createTrialModal('officer', 'sergeant', 'Inferno')
    .toJSON().components.map(item => item.component.custom_id);
  assert.deepEqual(sergeantFields, [
    'trial_incapacitations',
    'trial_gene_seed',
    'trial_armoury_data',
    'trial_squad',
    'trial_evidence'
  ]);
});

test('optional Hunt participants are not required in the modal', () => {
  const envKey = 'ZARTS_TEST_HUNT_REWARD_ROLE_ID';
  const previousValue = process.env[envKey];
  process.env[envKey] = 'test-role-id';

  try {
    const modal = createHuntModal({
      key: 'test_hunt',
      name: 'Test Hunt',
      description: 'Test challenge for modal validation.',
      requirements: [],
      rewardRoleEnv: envKey,
      scoring: { type: 'fixed', points: 1 },
      fields: [],
      completerMin: 1,
      completerMax: 1
    }).toJSON();

    assert.equal(modal.components[1].component.custom_id, 'hunt_squad');
    assert.equal(modal.components[1].component.required, false);
    assert.equal(modal.components[1].component.min_values, 0);
  } finally {
    if (previousValue === undefined) delete process.env[envKey];
    else process.env[envKey] = previousValue;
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
