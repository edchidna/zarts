'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getConfiguredChallenges,
  validateChallenge,
  createHuntModal,
  calculateHuntPoints
} = require('../src/features/hunts/discord');

test('the White Scars Hunt catalogue remains empty until challenge content is approved', () => {
  assert.deepEqual(getConfiguredChallenges(), []);
});

test('configurable Hunt challenge forms validate and serialize', () => {
  process.env.TEST_HUNT_REWARD_ROLE_ID = 'test-role';
  try {
    const challenge = {
      key: 'white_scars_test',
      name: 'White Scars Test Challenge',
      description: 'A test-only challenge definition.',
      requirements: ['Absolute difficulty'],
      rewardRoleEnv: 'TEST_HUNT_REWARD_ROLE_ID',
      scoring: {
        type: 'operations',
        difficulty: 'Absolute',
        geneSeedField: 'gene_seed',
        armouryDataField: 'armoury_data'
      },
      fields: [
        {
          id: 'gene_seed',
          label: 'Gene Seed',
          type: 'select',
          options: ['Yes', 'No']
        },
        {
          id: 'armoury_data',
          label: 'Armoury Data',
          type: 'select',
          options: ['0', '1', '2', '3']
        }
      ]
    };

    assert.equal(validateChallenge(challenge), true);
    assert.doesNotThrow(() => createHuntModal(challenge).toJSON());
    assert.equal(
      calculateHuntPoints(
        challenge,
        { gene_seed: 'Yes', armoury_data: '2' },
        2,
        true
      ),
      15
    );
  } finally {
    delete process.env.TEST_HUNT_REWARD_ROLE_ID;
  }
});

test('Hunt form validation rejects more than two challenge-specific fields', () => {
  process.env.TEST_HUNT_REWARD_ROLE_ID = 'test-role';
  try {
    assert.throws(() => validateChallenge({
      key: 'too_many_fields',
      name: 'Too Many Fields',
      description: 'Invalid test definition.',
      requirements: [],
      rewardRoleEnv: 'TEST_HUNT_REWARD_ROLE_ID',
      scoring: { type: 'fixed', points: 5 },
      fields: [
        { id: 'one', label: 'One', type: 'text' },
        { id: 'two', label: 'Two', type: 'text' },
        { id: 'three', label: 'Three', type: 'text' }
      ]
    }), /at most two/);
  } finally {
    delete process.env.TEST_HUNT_REWARD_ROLE_ID;
  }
});
