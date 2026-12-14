'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const scoring = require('../src/features/aar/scoring');

test('Operations scoring applies resource and squad bonuses', () => {
  assert.equal(scoring.calculateOperationsPoints({
    difficulty: 'Absolute',
    geneSeed: 'Yes',
    armouryData: 2,
    participantCount: 3
  }), 8);
});

test('Double AAR doubles base and resource bonuses but not squad bonus', () => {
  assert.equal(scoring.calculateOperationsPoints({
    difficulty: 'Absolute',
    geneSeed: 'Yes',
    armouryData: 2,
    participantCount: 2,
    doubleAar: true
  }), 15);
});

test('Stratagems uses its separate difficulty base', () => {
  assert.equal(scoring.calculateStratagemsPoints({
    difficulty: 'Substantial',
    geneSeed: 'No',
    armouryData: 0,
    participantCount: 1
  }), 5);
});

test('Siege scores completed groups of five waves only', () => {
  assert.equal(scoring.calculateSiegePoints({
    difficulty: 'Absolute',
    wavesCompleted: 12,
    participantCount: 2
  }), 11);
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

test('Average is not an available Operations difficulty', () => {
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
