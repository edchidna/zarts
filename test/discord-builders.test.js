'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ButtonStyle } = require('discord.js');
const { buildCommands } = require('../src/deploy-commands');
const {
  createPanel,
  createAarModal
} = require('../src/features/aar/discord');
const {
  createNeophytePanel,
  createAdvancedPanel,
  createTrialModal,
  createKeshigModal,
  createKeshigTrialMenu,
  createKeshigCompleterMenu,
  createKeshigBrotherhoodMenu
} = require('../src/features/trials/discord');
const { createHuntModal } = require('../src/features/hunts/discord');
const {
  buildAarReviewCard,
  buildTrialReviewCard,
  buildHuntReviewCard
} = require('../src/discord/review-cards');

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

test('Advanced panel combines Advanced, Officer and Keshig Trial categories', () => {
  const advanced = createAdvancedPanel();
  const advancedRow = advanced.components[0].toJSON();
  assert.equal(advancedRow.components.length, 5);
  assert.deepEqual(
    advancedRow.components.map(component => component.custom_id),
    ['zarts_advanced_veteran', 'zarts_advanced_bladeguard', 'zarts_advanced_sternguard', 'zarts_officer_trials', 'zarts_keshig_trials']
  );
  assert.match(advanced.embeds[0].data.description, /Officer Trials/);
  assert.match(advanced.embeds[0].data.description, /Keshig Trials/);
});



test('Keshig dropdown keeps both trials visible and member selectors remain separate', () => {
  const menu = createKeshigTrialMenu().toJSON().components[0];
  assert.deepEqual(menu.options.map(option => option.value), ['ebon_keshig', 'golden_keshig']);
  assert.ok(menu.options.every(option => option.default !== true));

  const completers = createKeshigCompleterMenu('golden_keshig').toJSON().components[0];
  assert.equal(completers.custom_id, 'zarts_keshig_completers:golden_keshig');
  assert.equal(completers.min_values, 1);
  assert.equal(completers.max_values, 3);

  const brotherhood = createKeshigBrotherhoodMenu('draft-token').toJSON().components[0];
  assert.equal(brotherhood.custom_id, 'zarts_keshig_brotherhood:draft-token');
  assert.equal(brotherhood.min_values, 0);
  assert.equal(brotherhood.max_values, 2);
});

test('Keshig forms serialize without combining Trial Completers and Brotherhood Members', () => {
  const ebon = createKeshigModal('ebon_keshig', 'draft-token').toJSON();
  assert.equal(ebon.components.length, 3);
  assert.deepEqual(ebon.components[0].component.options.map(option => option.value), [
    'Capture and Control', 'Seize Ground', 'Annihilation'
  ]);
  assert.deepEqual(
    ebon.components.map(item => item.component.custom_id),
    ['keshig_game_mode', 'keshig_result', 'trial_evidence']
  );

  const golden = createKeshigModal('golden_keshig', 'draft-token').toJSON();
  assert.equal(golden.components.length, 4);
  assert.deepEqual(golden.components[0].component.options.map(option => option.value), [
    'Inferno', 'Decapitation', 'Vox Liberatis', 'Reliquary', 'Fall of Atreus',
    'Ballistic Engine', 'Termination', 'Obelisk', 'Exfiltration', 'Vortex',
    'Reclamation', 'Disruption', 'Purgation'
  ]);
  assert.deepEqual(
    golden.components.map(item => item.component.custom_id),
    ['keshig_map', 'keshig_gene_seed', 'keshig_armoury_data', 'trial_evidence']
  );
  assert.equal(golden.custom_id, 'zarts_keshig_submit:golden_keshig:draft-token');
});


test('Keshig approved cards show only each completer individual progression', () => {
  const card = buildTrialReviewCard({
    submission: {
      id: 41,
      trial_system: 'keshig',
      trial_key: 'golden_keshig',
      submitter_id: 'submitter',
      details_json: JSON.stringify({ mapName: 'Decapitation', geneSeed: 'Yes', armouryData: 2 }),
      points_per_applicant: 0
    },
    completerIds: ['member-a', 'member-b'],
    participantIds: ['submitter', 'member-a', 'member-b'],
    brotherhoodMemberIds: ['member-a', 'member-b'],
    evidence: ['proof.png'],
    status: 'approved',
    keshigProgress: {
      'member-a': { completedMaps: ['Decapitation'], newlyCompleted: false },
      'member-b': { completedMaps: [], newlyCompleted: false }
    }
  }).toJSON();
  const text = card.components
    .filter(component => component.type === 10)
    .map(component => component.content)
    .join('\\n');
  assert.match(text, /^# ZARTS \/\/ KESHIG TRIAL$/m);
  assert.doesNotMatch(text, /ZARTS \/\/ ZARTS/);
  assert.match(text, /<@member-a>/);
  assert.match(text, /Decapitation: 1\/1/);
  assert.match(text, /No maps completed yet/);
  assert.doesNotMatch(text, /Inferno: 0\/1/);
});


test('Ebon Keshig approved card uses the single ZARTS prefix', () => {
  const card = buildTrialReviewCard({
    submission: {
      id: 42,
      trial_system: 'keshig',
      trial_key: 'ebon_keshig',
      submitter_id: 'submitter',
      details_json: JSON.stringify({ gameMode: 'Annihilation', result: 'Victory' }),
      points_per_applicant: 0
    },
    completerIds: ['member-a'],
    participantIds: ['submitter', 'member-a'],
    brotherhoodMemberIds: [],
    evidence: ['proof.png'],
    status: 'approved',
    keshigProgress: {
      'member-a': { victories: 2 }
    }
  }).toJSON();
  const text = card.components
    .filter(component => component.type === 10)
    .map(component => component.content)
    .join('\\n');
  assert.match(text, /^# ZARTS \/\/ EBON KESHIG TRIAL$/m);
  assert.doesNotMatch(text, /ZARTS \/\/ ZARTS/);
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



test('AAR review cards support Operations, Stratagems, Siege and PVP', () => {
  const scenarios = [
    ['operations', { operation: 'Inferno', difficulty: 'Absolute', geneSeed: 'Yes', armouryData: 2 }, /Operation.*Inferno/],
    ['stratagems', { difficulty: 'Absolute', geneSeed: 'No', armouryData: 1 }, /Difficulty.*Absolute/],
    ['siege', { difficulty: 'Absolute', wavesCompleted: 27 }, /Waves Counted for Scoring.*25/],
    ['pvp', { pvpGameMode: 'Annihilation', result: 'Victory' }, /PVP Game Mode.*Annihilation/]
  ];

  for (const [mode, details, expected] of scenarios) {
    const card = buildAarReviewCard({
      report: {
        id: 20,
        game_mode: mode,
        created_at: '2026-12-15 10:00:00',
        submitter_id: 'submitter',
        details_json: JSON.stringify({ mode, ...details }),
        points_per_participant: 8
      },
      participantIds: ['submitter', 'brother'],
      evidence: ['proof.png']
    }).toJSON();
    const text = card.components
      .filter(component => component.type === 10)
      .map(component => component.content)
      .join('\n');
    assert.match(text, expected);
    assert.ok(card.components.some(component => component.type === 12));
  }
});

test('all review categories build Servitor-style Components V2 cards with inline evidence galleries', () => {
  const evidence = ['proof-1.png', 'proof-2.png'];
  const aar = buildAarReviewCard({
    report: {
      id: 12,
      game_mode: 'operations',
      created_at: '2026-12-15 10:00:00',
      submitter_id: 'submitter',
      details_json: JSON.stringify({
        operation: 'Inferno',
        difficulty: 'Absolute',
        geneSeed: 'Yes',
        armouryData: 2
      }),
      points_per_participant: 8
    },
    participantIds: ['submitter', 'brother'],
    evidence
  }).toJSON();

  const neophyte = buildTrialReviewCard({
    submission: {
      id: 13,
      trial_system: 'neophyte',
      trial_key: 'trial_1',
      submitter_id: 'submitter',
      details_json: '{}',
      points_per_applicant: 0
    },
    completerIds: ['applicant'],
    participantIds: ['applicant', 'brother'],
    brotherhoodMemberIds: ['brother'],
    evidence
  }).toJSON();

  const advanced = buildTrialReviewCard({
    submission: {
      id: 14,
      trial_system: 'advanced',
      trial_key: 'bladeguard_chaos',
      submitter_id: 'applicant',
      details_json: JSON.stringify({ operationType: 'Chaos', difficulty: 'Absolute', geneSeed: 'Yes', armouryData: 0 }),
      points_per_applicant: 10
    },
    completerIds: ['applicant'],
    participantIds: ['applicant', 'brother'],
    brotherhoodMemberIds: ['brother'],
    evidence
  }).toJSON();

  const officer = buildTrialReviewCard({
    submission: {
      id: 15,
      trial_system: 'officer',
      trial_key: 'sergeant',
      submitter_id: 'applicant',
      details_json: JSON.stringify({ operation: 'Inferno', incapacitations: 0 }),
      points_per_applicant: 8
    },
    completerIds: ['applicant'],
    participantIds: ['applicant', 'brother'],
    brotherhoodMemberIds: ['brother'],
    evidence
  }).toJSON();

  const hunt = buildHuntReviewCard({
    submission: {
      id: 16,
      challenge_key: 'test_hunt',
      submitter_id: 'submitter',
      details_json: JSON.stringify({ result: 'Complete' }),
      points_per_participant: 5,
      double_aar_applied: 0,
      safety_flag: null,
      reward_role_id: null
    },
    challenge: {
      name: 'Test Hunt',
      requirements: ['Complete the challenge']
    },
    participantIds: ['submitter'],
    completerIds: ['submitter'],
    evidence
  }).toJSON();

  for (const card of [aar, neophyte, advanced, officer, hunt]) {
    assert.equal(card.type, 17);
    assert.ok(card.components.some(component => component.type === 12));
    const text = card.components
      .filter(component => component.type === 10)
      .map(component => component.content)
      .join('\n');
    assert.match(text, /PENDING REVIEW/);
    assert.match(text, /Evidence/);
    assert.doesNotMatch(text, /SERVITOR/);
  }
  assert.match(officer.components.filter(component => component.type === 10).map(component => component.content).join('\n'), /SERGEANT TRIAL/);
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
      mode: 'operations',
      scoring: { type: 'operations', difficulty: 'Absolute' },
      rewardRoleId: '12345678901234567'
    }).toJSON();

    assert.equal(modal.components[3].component.custom_id, 'hunt_squad');
    assert.equal(modal.components[3].component.required, false);
    assert.equal(modal.components[3].component.min_values, 0);
  } finally {
    if (previousValue === undefined) delete process.env[envKey];
    else process.env[envKey] = previousValue;
  }
});

test('AAR panel and all submission modals serialize successfully', () => {
  const panel = createPanel();
  assert.doesNotThrow(() => panel.embeds[0].toJSON());
  assert.doesNotThrow(() => panel.components[0].toJSON());
  const panelRow = panel.components[0].toJSON();
  assert.equal(panelRow.components[4].label, 'Hunts');
  assert.equal(panelRow.components[4].style, ButtonStyle.Danger);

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
