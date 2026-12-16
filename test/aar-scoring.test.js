'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('../src/features/aar/scoring');

test('Operations scoring follows the approved White Scars point table', () => {
  assert.deepEqual(scoring.OPERATIONS_DIFFICULTY_POINTS, {
    Substantial: 1,
    Ruthless: 2,
    Lethal: 3,
    Absolute: 4
  });
  assert.equal(scoring.calculateOperationsPoints({
    difficulty: 'Absolute',
    geneSeed: 'Yes',
    armouryData: 2,
    participantCount: 3
  }), 7);
});

test('Double AAR doubles base and resource bonuses but not Brotherhood bonus', () => {
  assert.equal(scoring.calculateOperationsPoints({
    difficulty: 'Absolute',
    geneSeed: 'Yes',
    armouryData: 2,
    participantCount: 2,
    doubleAar: true
  }), 13);
});

test('Stratagems uses its approved separate difficulty base', () => {
  assert.deepEqual(scoring.STRATAGEMS_DIFFICULTY_POINTS, {
    Substantial: 4,
    Absolute: 5
  });
  assert.equal(scoring.calculateStratagemsPoints({
    difficulty: 'Substantial',
    geneSeed: 'No',
    armouryData: 0,
    participantCount: 1
  }), 4);
  assert.equal(scoring.calculateStratagemsPoints({
    difficulty: 'Absolute',
    geneSeed: 'No',
    armouryData: 0,
    participantCount: 1
  }), 5);
});

test('Siege scores completed groups of five waves using approved values', () => {
  assert.equal(scoring.calculateSiegePoints({
    difficulty: 'Absolute',
    wavesCompleted: 12,
    participantCount: 2
  }), 9);
  assert.equal(scoring.calculateSiegePoints({
    difficulty: 'Substantial',
    wavesCompleted: 30,
    participantCount: 1
  }), 18);
  assert.equal(scoring.calculateSiegePoints({
    difficulty: 'Absolute',
    wavesCompleted: 25,
    participantCount: 1
  }), 20);
});

test('PVP victory and defeat use distinct base points', () => {
  assert.equal(scoring.calculatePvpPoints({
    gameMode: 'Annihilation',
    result: 'Victory',
    participantCount: 1,
    doubleAar: true
  }), 6);
  assert.equal(scoring.calculatePvpPoints({
    gameMode: 'Capture and Control',
    result: 'Defeat',
    participantCount: 2
  }), 2);
});

test('Average Operations difficulty is no longer eligible', () => {
  assert.equal(Object.hasOwn(scoring.OPERATIONS_DIFFICULTY_POINTS, 'Average'), false);
  assert.throws(() => scoring.calculateOperationsPoints({
    difficulty: 'Average',
    geneSeed: 'No',
    armouryData: 0,
    participantCount: 1
  }), /Invalid Operations difficulty/);
});

test('invalid scoring input is rejected', () => {
  assert.throws(() => scoring.calculateSiegePoints({
    difficulty: 'Average',
    wavesCompleted: 4,
    participantCount: 1
  }), /Invalid Siege difficulty/);
});
