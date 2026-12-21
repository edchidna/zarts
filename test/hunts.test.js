'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { HUNT_CHALLENGES, getHuntChallenge } = require('../src/features/hunts/catalogue');
const {
  getConfiguredChallenges,
  validateChallenge,
  createHuntCompleterSelector,
  createHuntModal,
  buildHuntParticipantIds,
  calculateHuntPoints,
  buildHuntDetails
} = require('../src/features/hunts/discord');

test('all fifteen approved White Scars Hunts are configured with their reward roles', () => {
  assert.equal(HUNT_CHALLENGES.length, 15);
  assert.equal(getConfiguredChallenges().length, 15);
  assert.equal(getHuntChallenge('the_last_rider').solo, true);
  assert.deepEqual(
    HUNT_CHALLENGES.map(challenge => challenge.rewardRoleId),
    [
      '1582029880433049762',
      '1582029988520136878',
      '1582031953505550477',
      '1582032693313409105',
      '1582035649131843725',
      '1582036491390165235',
      '1582036984296382504',
      '1584459824337526956',
      '1584459928653922314',
      '1584460029791314032',
      '1584460108187050024',
      '1584460177963221034',
      '1584460241897005208',
      '1584460331491795057',
      '1584460393764618330'
    ]
  );
});

test('Hunt challenge names show only the approved names without Hunt numbering', () => {
  assert.deepEqual(
    HUNT_CHALLENGES.map(challenge => challenge.name),
    [
      'STORM OF BOLTS',
      'DANCE OF BLADES',
      'THE LAST RIDER',
      'TEMPEST UNBOUND',
      'THE GREAT SLAUGHTER',
      'THE UNYIELDING HORDE',
      'CRUCIBLE OF BLOOD',
      'Thunder of the Steppe',
      "The Great Khan's Pursuit",
      'Wrath of the Storm',
      'Last Ride of Jaghatai',
      'The Iron Tempest',
      'Lightning Advance',
      'Silent Reaper',
      'Unbroken Wall'
    ]
  );
  assert.equal(HUNT_CHALLENGES.some(challenge => /^Hunt\s+\d+/i.test(challenge.name)), false);
});

test('each Hunt uses its existing game-mode form structure', () => {
  for (const challenge of HUNT_CHALLENGES) {
    assert.equal(validateChallenge(challenge), true);
    assert.doesNotThrow(() => createHuntModal(challenge).toJSON());
  }
  const lastRider = createHuntModal(getHuntChallenge('the_last_rider')).toJSON();
  const lastRiderCustomIds = JSON.stringify(lastRider);
  assert.equal(lastRiderCustomIds.includes('hunt_squad'), false);
  assert.equal(lastRiderCustomIds.includes('hunt_operation'), true);
  const pvpHunt = JSON.stringify(createHuntModal(getHuntChallenge('the_great_slaughter')).toJSON());
  assert.equal(pvpHunt.includes('Helbrute Onslaught'), false);
});

test('Hunt challenge descriptions do not create combined-damage or kill form fields', () => {
  for (const key of ['storm_of_bolts', 'dance_of_blades', 'the_great_slaughter']) {
    const modal = JSON.stringify(createHuntModal(getHuntChallenge(key)).toJSON());
    assert.equal(modal.includes('Damage'), false);
    assert.equal(modal.includes('Kills'), false);
  }
});

test('Hunt scoring uses the approved game-mode point values and Double AAR rules', () => {
  const operations = getHuntChallenge('storm_of_bolts');
  assert.equal(calculateHuntPoints(operations, {
    geneSeed: 'Yes',
    armouryData: 2
  }, 2, true), 13);

  const stratagems = getHuntChallenge('tempest_unbound');
  assert.equal(calculateHuntPoints(stratagems, {
    geneSeed: 'No',
    armouryData: 0
  }, 1, false), 5);

  const siege = getHuntChallenge('the_unyielding_horde');
  assert.equal(calculateHuntPoints(siege, { wavesCompleted: 30 }, 1, false), 18);

  const absoluteSiege = getHuntChallenge('crucible_of_blood');
  assert.equal(calculateHuntPoints(absoluteSiege, { wavesCompleted: 25 }, 1, false), 20);

  const pvp = getHuntChallenge('the_great_slaughter');
  assert.equal(calculateHuntPoints(pvp, {
    gameMode: 'Annihilation',
    result: 'Victory'
  }, 1, false), 3);
});


test('new Absolute Stratagems Hunts reuse Stratagems scoring and require a full three-member team', () => {
  const keys = [
    'thunder_of_the_steppe',
    'the_great_khans_pursuit',
    'wrath_of_the_storm',
    'last_ride_of_jaghatai',
    'the_iron_tempest',
    'lightning_advance',
    'silent_reaper'
  ];
  for (const key of keys) {
    const challenge = getHuntChallenge(key);
    assert.equal(challenge.mode, 'stratagems');
    assert.deepEqual(challenge.scoring, { type: 'stratagems', difficulty: 'Absolute' });
    assert.equal(challenge.minimumParticipants, 3);
    const modal = JSON.stringify(createHuntModal(challenge, {
      submitterId: 'submitter',
      completerIds: ['submitter'],
      maxAdditionalParticipants: 2
    }).toJSON());
    assert.equal(modal.includes('hunt_gene_seed'), true);
    assert.equal(modal.includes('hunt_armoury_data'), true);
    assert.equal(modal.includes('hunt_evidence'), true);
    assert.equal(modal.includes('hunt_squad'), true);
  }
});

test('Unbroken Wall supports true solo Absolute Siege and leaves the 20-wave decision to officers', () => {
  const challenge = getHuntChallenge('unbroken_wall');
  assert.equal(challenge.mode, 'siege');
  assert.equal(challenge.solo, true);
  assert.deepEqual(challenge.scoring, { type: 'siege', difficulty: 'Absolute' });

  const selector = createHuntCompleterSelector(challenge).toJSON();
  assert.equal(selector.components[0].max_values, 1);

  const modal = JSON.stringify(createHuntModal(challenge, {
    submitterId: 'submitter',
    completerIds: ['submitter'],
    maxAdditionalParticipants: 0
  }).toJSON());
  assert.equal(modal.includes('hunt_waves_completed'), true);
  assert.equal(modal.includes('hunt_evidence'), true);
  assert.equal(modal.includes('hunt_squad'), false);

  assert.deepEqual(
    buildHuntParticipantIds('submitter', ['submitter'], [], challenge),
    ['submitter']
  );
  assert.deepEqual(
    buildHuntDetails(challenge, { getTextInputValue: () => '5' }),
    { wavesCompleted: 5 }
  );
  assert.equal(calculateHuntPoints(challenge, { wavesCompleted: 20 }, 1, false), 16);
});

test('Last Rider only permits its four approved solo Operations', () => {
  const challenge = getHuntChallenge('the_last_rider');
  assert.deepEqual(challenge.operationOptions, [
    'Decapitation', 'Vortex', 'Reclamation', 'Exfiltration'
  ]);
});


test('Storm of Bolts and Dance of Blades use their updated damage targets', () => {
  assert.equal(
    getHuntChallenge('storm_of_bolts').description,
    'Absolute Difficulty, score a combined ranged damage of 50,000.'
  );
  assert.deepEqual(
    getHuntChallenge('storm_of_bolts').requirements,
    ['Absolute Operations. Combined ranged damage target: 50,000.']
  );
  assert.equal(
    getHuntChallenge('dance_of_blades').description,
    'Absolute Difficulty, score a combined melee damage of 35,000.'
  );
  assert.deepEqual(
    getHuntChallenge('dance_of_blades').requirements,
    ['Absolute Operations. Combined melee damage target: 35,000.']
  );
});

test('Hunt Challenge Completers use a separate selector with solo limits for Last Rider and Unbroken Wall', () => {
  const selector = createHuntCompleterSelector(getHuntChallenge('storm_of_bolts'), 'session-token').toJSON();
  assert.equal(selector.components[0].custom_id, 'zarts_hunt_completers:session-token');
  assert.equal(selector.components[0].min_values, 1);
  assert.equal(selector.components[0].max_values, 3);

  const soloSelector = createHuntCompleterSelector(getHuntChallenge('the_last_rider')).toJSON();
  assert.equal(soloSelector.components[0].max_values, 1);

  const soloSiegeSelector = createHuntCompleterSelector(getHuntChallenge('unbroken_wall')).toJSON();
  assert.equal(soloSiegeSelector.components[0].max_values, 1);
});

test('Hunt form retains challenge-specific fields and only offers remaining squad capacity', () => {
  const challenge = getHuntChallenge('storm_of_bolts');
  const modal = createHuntModal(challenge, {
    submitterId: 'submitter',
    completerIds: ['submitter', 'completer'],
    maxAdditionalParticipants: 1,
    workflowId: 'session-token'
  }).toJSON();
  const modalJson = JSON.stringify(modal);
  assert.equal(modal.custom_id, 'zarts_hunt_submit:storm_of_bolts:session-token');
  assert.equal(modalJson.includes('hunt_operation'), true);
  assert.equal(modalJson.includes('hunt_gene_seed'), true);
  assert.equal(modalJson.includes('hunt_armoury_data'), true);
  assert.equal(modalJson.includes('hunt_evidence'), true);
  assert.equal(modalJson.includes('Additional Brotherhood Members'), true);
  assert.equal(modalJson.includes('"max_values":1'), true);

  const fullSquadModal = JSON.stringify(createHuntModal(challenge, {
    submitterId: 'submitter',
    completerIds: ['completer-one', 'completer-two'],
    maxAdditionalParticipants: 0
  }).toJSON());
  assert.equal(fullSquadModal.includes('hunt_squad'), false);

  const soloModal = JSON.stringify(createHuntModal(getHuntChallenge('the_last_rider'), {
    submitterId: 'submitter',
    completerIds: ['submitter'],
    maxAdditionalParticipants: 0
  }).toJSON());
  assert.equal(soloModal.includes('hunt_squad'), false);
});

test('Hunt completers and additional participants remain distinct within the three-member squad limit', () => {
  assert.deepEqual(
    buildHuntParticipantIds(
      'submitter',
      ['submitter', 'completer'],
      ['additional'],
      getHuntChallenge('storm_of_bolts')
    ),
    ['submitter', 'completer', 'additional']
  );

  assert.throws(
    () => buildHuntParticipantIds(
      'submitter',
      ['completer-one', 'completer-two'],
      ['completer-one'],
      getHuntChallenge('storm_of_bolts')
    ),
    /already included/
  );
  assert.throws(
    () => buildHuntParticipantIds(
      'submitter',
      ['completer-one', 'completer-two'],
      ['additional'],
      getHuntChallenge('storm_of_bolts')
    ),
    /cannot exceed three/
  );
  assert.throws(
    () => buildHuntParticipantIds(
      'submitter',
      ['another-member'],
      [],
      getHuntChallenge('the_last_rider')
    ),
    /solo challenge/
  );
  assert.deepEqual(
    buildHuntParticipantIds(
      'submitter',
      ['submitter'],
      [],
      getHuntChallenge('the_last_rider')
    ),
    ['submitter']
  );
});
