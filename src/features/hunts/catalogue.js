'use strict';

// White Scars Hunt challenges approved for the Zarts AAR system.
const HUNT_CHALLENGES = Object.freeze([
  {
    key: 'storm_of_bolts',
    name: 'STORM OF BOLTS',
    description: 'Absolute Difficulty, score a combined ranged damage of 50,000.',
    requirements: ['Absolute Operations. Combined ranged damage target: 50,000.'],
    mode: 'operations',
    scoring: { type: 'operations', difficulty: 'Absolute' },
    rewardRoleId: '1582029880433049762'
  },
  {
    key: 'dance_of_blades',
    name: 'DANCE OF BLADES',
    description: 'Absolute Difficulty, score a combined melee damage of 35,000.',
    requirements: ['Absolute Operations. Combined melee damage target: 35,000.'],
    mode: 'operations',
    scoring: { type: 'operations', difficulty: 'Absolute' },
    rewardRoleId: '1582029988520136878'
  },
  {
    key: 'the_last_rider',
    name: 'THE LAST RIDER',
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
    name: 'TEMPEST UNBOUND',
    description: 'Absolute Custom Stratagems: Inferno.',
    requirements: ['Complete Absolute Custom Stratagems on Inferno.'],
    mode: 'stratagems',
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1582032693313409105'
  },
  {
    key: 'the_great_slaughter',
    name: 'THE GREAT SLAUGHTER',
    description: 'PVP Gain a total of 30 kills within your squad.',
    requirements: ['PVP squad target: 30 kills.', 'Helbrute Onslaught is not eligible.'],
    mode: 'pvp',
    gameModeOptions: ['Capture and Control', 'Seize Ground', 'Annihilation'],
    scoring: { type: 'pvp' },
    rewardRoleId: '1582035649131843725'
  },
  {
    key: 'the_unyielding_horde',
    name: 'THE UNYIELDING HORDE',
    description: 'Complete 30 Waves.',
    requirements: ['Complete 30 waves of Substantial Siege.'],
    mode: 'siege',
    scoring: { type: 'siege', difficulty: 'Substantial' },
    rewardRoleId: '1582036491390165235'
  },
  {
    key: 'crucible_of_blood',
    name: 'CRUCIBLE OF BLOOD',
    description: 'Complete 25 Waves.',
    requirements: ['Complete 25 waves of Absolute Siege.'],
    mode: 'siege',
    scoring: { type: 'siege', difficulty: 'Absolute' },
    rewardRoleId: '1582036984296382504'
  }
  ,
  {
    key: 'thunder_of_the_steppe',
    name: 'Thunder of the Steppe',
    description: 'Absolute Stratagems with full team of White Scars',
    requirements: ['Complete Absolute Stratagems with a full team of three White Scars.'],
    mode: 'stratagems',
    minimumParticipants: 3,
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1584459824337526956'
  },
  {
    key: 'the_great_khans_pursuit',
    name: "The Great Khan's Pursuit",
    description: 'Absolute Stratagems with full team of White Scars',
    requirements: ['Complete Absolute Stratagems with a full team of three White Scars.'],
    mode: 'stratagems',
    minimumParticipants: 3,
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1584459928653922314'
  },
  {
    key: 'wrath_of_the_storm',
    name: 'Wrath of the Storm',
    description: 'Absolute Stratagems with full team of White Scars',
    requirements: ['Complete Absolute Stratagems with a full team of three White Scars.'],
    mode: 'stratagems',
    minimumParticipants: 3,
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1584460029791314032'
  },
  {
    key: 'last_ride_of_jaghatai',
    name: 'Last Ride of Jaghatai',
    description: 'Absolute Stratagems with full team of White Scars',
    requirements: ['Complete Absolute Stratagems with a full team of three White Scars.'],
    mode: 'stratagems',
    minimumParticipants: 3,
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1584460108187050024'
  },
  {
    key: 'the_iron_tempest',
    name: 'The Iron Tempest',
    description: 'Absolute Stratagems with full team of White Scars',
    requirements: ['Complete Absolute Stratagems with a full team of three White Scars.'],
    mode: 'stratagems',
    minimumParticipants: 3,
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1584460177963221034'
  },
  {
    key: 'lightning_advance',
    name: 'Lightning Advance',
    description: 'Absolute Stratagems with full team of White Scars',
    requirements: ['Complete Absolute Stratagems with a full team of three White Scars.'],
    mode: 'stratagems',
    minimumParticipants: 3,
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1584460241897005208'
  },
  {
    key: 'silent_reaper',
    name: 'Silent Reaper',
    description: 'Absolute Stratagems with full team of White Scars',
    requirements: ['Complete Absolute Stratagems with a full team of three White Scars.'],
    mode: 'stratagems',
    minimumParticipants: 3,
    scoring: { type: 'stratagems', difficulty: 'Absolute' },
    rewardRoleId: '1584460331491795057'
  },
  {
    key: 'unbroken_wall',
    name: 'Unbroken Wall',
    description: 'True Solo Absolute Siege - 20 waves',
    requirements: ['Complete 20 waves of Absolute Siege alone. Officers verify the 20-wave requirement during review.'],
    mode: 'siege',
    solo: true,
    scoring: { type: 'siege', difficulty: 'Absolute' },
    rewardRoleId: '1584460393764618330'
  }
]);

function getHuntChallenge(key) {
  return HUNT_CHALLENGES.find(challenge => challenge.key === key) || null;
}

module.exports = { HUNT_CHALLENGES, getHuntChallenge };
