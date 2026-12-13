'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const {
  resolveOrduHistoryRanks,
  getBrotherhoodDisplayName
} = require('../src/features/orduhistory/discord');
const { createOrduHistoryCard } = require('../src/features/orduhistory/card');

test('OrduHistory uses specific rank titles without hierarchy prefixes', () => {
  const officerAndAuxiliary = resolveOrduHistoryRanks({
    main_rank_key: 'veteran',
    officer_rank_key: 'lieutenant',
    auxiliary_department_key: 'techmarines',
    auxiliary_rank_key: 'master_of_the_forge'
  });
  assert.deepEqual(officerAndAuxiliary, {
    rankLine1: 'Lieutenant',
    rankLine2: 'Master of the Forge'
  });

  const mainAndAuxiliary = resolveOrduHistoryRanks({
    main_rank_key: 'battle_brother',
    officer_rank_key: null,
    auxiliary_department_key: 'chaplains',
    auxiliary_rank_key: 'voice_of_the_storm'
  });
  assert.deepEqual(mainAndAuxiliary, {
    rankLine1: 'Battle-Brother',
    rankLine2: 'Voice of the Storm'
  });

  const ordinaryMember = resolveOrduHistoryRanks({
    main_rank_key: 'proven_warrior',
    officer_rank_key: null,
    auxiliary_department_key: null,
    auxiliary_rank_key: null
  });
  assert.deepEqual(ordinaryMember, {
    rankLine1: 'Proven Warrior',
    rankLine2: ''
  });
});

test('OrduHistory identifies the Windspeaker Brotherhood affiliation without a category prefix', () => {
  const member = {
    roles: {
      cache: new Map([['windspeaker-role', { id: 'windspeaker-role' }]])
    }
  };
  assert.equal(
    getBrotherhoodDisplayName(member, { rankRoles: { windspeaker: 'windspeaker-role' } }),
    'Windspeaker Brotherhood'
  );
  assert.equal(
    getBrotherhoodDisplayName(member, { rankRoles: { windspeaker: 'other-role' } }),
    '—'
  );
});

test('OrduHistory renders the original card design as a PNG attachment', async () => {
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
