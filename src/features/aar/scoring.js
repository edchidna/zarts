'use strict';

const OPERATIONS_DIFFICULTY_POINTS = Object.freeze({
  Average: 1,
  Substantial: 2,
  Ruthless: 3,
  Lethal: 4,
  Absolute: 5
});

const STRATAGEMS_DIFFICULTY_POINTS = Object.freeze({
  Substantial: 5,
  Absolute: 6
});

const SIEGE_DIFFICULTY_POINTS = Object.freeze({
  Substantial: 3,
  Absolute: 5
});

const PVP_RESULT_POINTS = Object.freeze({
  Victory: 3,
  Defeat: 1
});

const PVP_GAME_MODES = Object.freeze([
  'Capture and Control',
  'Seize Ground',
  'Annihilation',
  'Helbrute Onslaught'
]);

function squadBonus(participantCount) {
  if (!Number.isInteger(participantCount) || participantCount < 1 || participantCount > 3) {
    throw new RangeError('AAR participant count must be between one and three.');
  }
  return participantCount > 1 ? 1 : 0;
}

function applyDoubleAar(multipliedPoints, bonusPoints, enabled) {
  return (enabled ? multipliedPoints * 2 : multipliedPoints) + bonusPoints;
}

function calculateOperationsPoints({
  difficulty,
  geneSeed,
  armouryData,
  participantCount,
  doubleAar = false
}) {
  const base = OPERATIONS_DIFFICULTY_POINTS[difficulty];
  if (!base) throw new TypeError('Invalid Operations difficulty.');
  if (!['Yes', 'No'].includes(geneSeed)) throw new TypeError('Invalid Gene Seed selection.');
  if (!Number.isInteger(armouryData) || armouryData < 0 || armouryData > 3) {
    throw new TypeError('Armoury Data must be an integer from zero to three.');
  }

  const resourceBonus = (geneSeed === 'Yes' ? 1 : 0) + armouryData * 0.5;
  const brotherhoodBonus = squadBonus(participantCount);
  return applyDoubleAar(base + resourceBonus, brotherhoodBonus, doubleAar);
}

function calculateStratagemsPoints({
  difficulty,
  geneSeed,
  armouryData,
  participantCount,
  doubleAar = false
}) {
  const base = STRATAGEMS_DIFFICULTY_POINTS[difficulty];
  if (!base) throw new TypeError('Invalid Stratagems difficulty.');
  if (!['Yes', 'No'].includes(geneSeed)) throw new TypeError('Invalid Gene Seed selection.');
  if (!Number.isInteger(armouryData) || armouryData < 0 || armouryData > 3) {
    throw new TypeError('Armoury Data must be an integer from zero to three.');
  }

  const resourceBonus = (geneSeed === 'Yes' ? 1 : 0) + armouryData * 0.5;
  return applyDoubleAar(
    base + resourceBonus,
    squadBonus(participantCount),
    doubleAar
  );
}

function calculateSiegePoints({
  difficulty,
  wavesCompleted,
  participantCount,
  doubleAar = false
}) {
  const pointsPerGroup = SIEGE_DIFFICULTY_POINTS[difficulty];
  if (!pointsPerGroup) throw new TypeError('Invalid Siege difficulty.');
  if (!Number.isSafeInteger(wavesCompleted) || wavesCompleted < 1) {
    throw new TypeError('Waves completed must be a positive whole number.');
  }

  const base = Math.floor(wavesCompleted / 5) * pointsPerGroup;
  return applyDoubleAar(base, squadBonus(participantCount), doubleAar);
}

function calculatePvpPoints({
  gameMode,
  result,
  participantCount,
  doubleAar = false
}) {
  if (!PVP_GAME_MODES.includes(gameMode)) throw new TypeError('Invalid PVP game mode.');
  const base = PVP_RESULT_POINTS[result];
  if (!base) throw new TypeError('Invalid PVP result.');
  return applyDoubleAar(base, squadBonus(participantCount), doubleAar);
}

module.exports = {
  OPERATIONS_DIFFICULTY_POINTS,
  STRATAGEMS_DIFFICULTY_POINTS,
  SIEGE_DIFFICULTY_POINTS,
  PVP_RESULT_POINTS,
  PVP_GAME_MODES,
  calculateOperationsPoints,
  calculateStratagemsPoints,
  calculateSiegePoints,
  calculatePvpPoints
};
