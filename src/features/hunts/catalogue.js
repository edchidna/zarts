'use strict';

// White Scars Hunt challenges approved for the Zarts AAR system.
const HUNT_CHALLENGES = Object.freeze([
  {
    key: 'storm_of_bolts',
    name: 'Hunt 1 — STORM OF BOLTS',
    description: 'Absolute Difficulty, score a combined ranged damage of 30,000.',
    requirements: ['Absolute Operations. Combined ranged damage target: 30,000.'],
    mode: 'operations',
    scoring: { type: 'operations', difficulty: 'Absolute' },
    rewardRoleId: '1582029880433049762'
  },
  {
    key: 'dance_of_blades',
    name: 'Hunt 2 — DANCE OF BLADES',
    description: 'Absolute Difficulty, score a combined melee damage of 25,000.',
    requirements: ['Absolute Operations. Combined melee damage target: 25,000.'],
    mode: 'operations',
    scoring: { type: 'operations', difficulty: 'Absolute' },
    rewardRoleId: '1582029988520136878'
  },
  {
    key: 'the_last_rider',
    name: 'Hunt 3 — THE LAST RIDER',
    description: 'Complete an Absolute Solo.',
    requirements: ['Complete an Absolute Solo Operation.', 'Available Operations: Decapitation, Vortex, Reclamation or Exfiltration.'],
    mode: 'operations',
    operationOptions: ['Decapitation', 'Vortex', 'Reclamation', 'Exfiltration'],
    solo: true,
    scoring: { type: 'operations', difficulty: 'Absolute' },
    rewardRoleId: '1582031953505550477'
  },
  {
    key: 'tempest_unbound',
    name: 'Hunt 4 — TEMPEST UNBOUND',
    description: 'Absolute Custom Stratagems: Inferno.',
    requirements: ['Complete Absolute Custom Stratagems on Inferno.'],
    mode: 'stratagems',
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1582032693313409105'
  },
  {
    key: 'the_great_slaughter',
    name: 'Hunt 5 — THE GREAT SLAUGHTER',
    description: 'PVP Gain a total of 30 kills within your squad.',
    requirements: ['PVP squad target: 30 kills.', 'Helbrute Onslaught is not eligible.'],
    mode: 'pvp',
    gameModeOptions: ['Capture and Control', 'Seize Ground', 'Annihilation'],
    scoring: { type: 'pvp' },
    rewardRoleId: '1582035649131843725'
  },
  {
    key: 'the_unyielding_horde',
    name: 'Hunt 6 — THE UNYIELDING HORDE',
    description: 'Complete 30 Waves.',
    requirements: ['Complete 30 waves of Substantial Siege.'],
    mode: 'siege',
    scoring: { type: 'siege', difficulty: 'Substantial' },
    rewardRoleId: '1582036491390165235'
  },
  {
    key: 'crucible_of_blood',
    name: 'Hunt 7 — CRUCIBLE OF BLOOD',
    description: 'Complete 25 Waves.',
    requirements: ['Complete 25 waves of Absolute Siege.'],
    mode: 'siege',
    scoring: { type: 'siege', difficulty: 'Absolute' },
    rewardRoleId: '1582036984296382504'
  }
]);

function getHuntChallenge(key) {
  return HUNT_CHALLENGES.find(challenge => challenge.key === key) || null;
}

module.exports = { HUNT_CHALLENGES, getHuntChallenge };
