'use strict';

// Intentionally empty. White Scars Hunt names, requirements, modes,
// completion conditions, points and reward roles are supplied individually.
// Do not import or rename Servitor's former Iron Wolves challenge catalogue.
const HUNT_CHALLENGES = Object.freeze([]);

function getHuntChallenge(key) {
  return HUNT_CHALLENGES.find(challenge => challenge.key === key) || null;
}

module.exports = { HUNT_CHALLENGES, getHuntChallenge };
