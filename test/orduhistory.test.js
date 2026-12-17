'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const {
  resolveOrduHistoryRanks,
  getBrotherhoodDisplayName
} = require('../src/features/orduhistory/discord');
const { createOrduHistoryCard } = require('../src/features/orduhistory/card');

test('OrduHistory uses Discord roles and ignores stale database rank fields', () => {
  const memberWithForgeLord = {
    roles: {
      cache: new Map([
        ['neophyte-role', { id: 'neophyte-role' }],
        ['forge-lord-role', { id: 'forge-lord-role' }]
      ])
    }
  };
  const forgeLordConfig = {
    rankRoles: { neophyte: 'neophyte-role' },
    auxiliaryRoles: {
      techmarines: {
        forgeLord: 'forge-lord-role'
      }
    }
  };

  assert.deepEqual(resolveOrduHistoryRanks({
    main_rank_key: 'neophyte',
    officer_rank_key: null,
    auxiliary_department_key: null,
    auxiliary_rank_key: null
  }, memberWithForgeLord, forgeLordConfig), {
    rankLine1: 'Neophyte',
    rankLine2: 'Forge Lord'
  });

  const memberWithMainAndAuxiliaryRanks = {
    roles: {
      cache: new Map([
        ['battle-brother-role', { id: 'battle-brother-role' }],
        ['voice-storm-role', { id: 'voice-storm-role' }]
      ])
    }
  };
  const combinedConfig = {
    rankRoles: { battleBrother: 'battle-brother-role' },
    auxiliaryRoles: {
      chaplains: { voiceOfTheStorm: 'voice-storm-role' }
    }
  };

  assert.deepEqual(resolveOrduHistoryRanks({
    main_rank_key: 'neophyte',
    auxiliary_department_key: 'techmarines',
    auxiliary_rank_key: 'tech_aspirant'
  }, memberWithMainAndAuxiliaryRanks, combinedConfig), {
    rankLine1: 'Battle-Brother',
    rankLine2: 'Voice of the Storm'
  });
});

test('OrduHistory uses an Auxiliary rank as Rank One when no main or officer rank exists', () => {
  const member = {
    roles: { cache: new Map([['forge-lord-role', { id: 'forge-lord-role' }]]) }
  };
  const config = {
    auxiliaryRoles: { techmarines: { forgeLord: 'forge-lord-role' } }
  };
  assert.deepEqual(resolveOrduHistoryRanks({}, member, config), {
    rankLine1: 'Forge Lord',
    rankLine2: ''
  });
});

test('OrduHistory displays selected main and auxiliary affiliations without category prefixes', () => {
  const member = {
    roles: {
      cache: new Map([
        ['firefist-role', { id: 'firefist-role' }],
        ['forge-role', { id: 'forge-role' }]
      ])
    }
  };
  const config = {
    brotherhoodRoles: {
      firefist: 'firefist-role',
      eagle: 'eagle-role',
      windspeaker: 'windspeaker-role',
      spearpoint: 'spearpoint-role'
    },
    auxiliaryAffiliationRoles: {
      techmarines: 'forge-role',
      chaplains: 'chaplain-role',
      stormseers: 'stormseer-role',
      emchis: 'emchi-role'
    }
  };
  assert.equal(
    getBrotherhoodDisplayName(member, config),
    'Firefist Brotherhood / Mechanicus'
  );
  assert.equal(
    getBrotherhoodDisplayName({ roles: { cache: new Map() } }, config),
    '—'
  );
});

test('OrduHistory renders the White Scars card design as a PNG attachment', async () => {
  const avatar = await sharp({
    create: {
      width: 64,
      height: 64,
      channels: 4,
      background: { r: 90, g: 110, b: 130, alpha: 1 }
    }
  }).png().toBuffer();

  const card = await createOrduHistoryCard({
    displayName: 'White Scars Test Member',
    rankLine1: 'Lieutenant',
    rankLine2: 'Master of the Forge',
    brotherhoodName: 'Windspeaker Brotherhood',
    avatarUrl: 'data:image/png;base64,' + avatar.toString('base64'),
    aarPoints: 125.5,
    geneSeedTotal: 3,
    armouryDataTotal: 12.5,
    honorLayout: {
      layoutMode: 'fixed',
      leftColumn: [{ display_name: 'Honor 1', display_order: 1, count: 2 }],
      rightColumn: Array(5).fill(null)
    }
  });

  assert.ok(Buffer.isBuffer(card));
  assert.equal(card.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.ok(card.length > 10000);
});


test('OrduHistory recognizes the confirmed Great Khan and rank roles', () => {
  const member = {
    roles: {
      cache: new Map([
        ['great-khan-role', { id: 'great-khan-role' }],
        ['master-forge-role', { id: 'master-forge-role' }],
        ['khan-role', { id: 'khan-role' }]
      ])
    }
  };
  const config = {
    roles: { greatKhan: 'great-khan-role' },
    rankRoles: { officerKhan: 'khan-role' },
    auxiliaryRoles: {
      techmarines: { masterOfTheForge: 'master-forge-role' }
    }
  };
  assert.deepEqual(resolveOrduHistoryRanks({
    main_rank_key: 'veteran',
    officer_rank_key: 'khan',
    auxiliary_department_key: 'techmarines',
    auxiliary_rank_key: 'forge_lord'
  }, member, config), {
    rankLine1: 'Great Khan',
    rankLine2: 'Master of the Forge'
  });
});


test('OrduHistory displays the four renamed auxiliary departments', () => {
  const member = {
    roles: {
      cache: new Map([
        ['mechanicus-role', { id: 'mechanicus-role' }],
        ['reclusiam-role', { id: 'reclusiam-role' }],
        ['librarius-role', { id: 'librarius-role' }],
        ['apothecarion-role', { id: 'apothecarion-role' }]
      ])
    }
  };
  const config = {
    auxiliaryAffiliationRoles: {
      techmarines: 'mechanicus-role',
      chaplains: 'reclusiam-role',
      stormseers: 'librarius-role',
      emchis: 'apothecarion-role'
    }
  };
  assert.equal(
    getBrotherhoodDisplayName(member, config),
    'Mechanicus / Reclusiam / Librarius / Apothecarion'
  );
});
