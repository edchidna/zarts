'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createOrduHistoryCard } = require('../src/features/orduhistory/card');

test('OrduHistory renders a White Scars profile card with local assets', async () => {
  const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/+Y8AAAAASUVORK5CYII=';
  const card = await createOrduHistoryCard({
    displayName: 'Test White Scar',
    rankLine1: 'Battle-Brother',
    rankLine2: 'Tech Aspirant',
    brotherhoodName: 'Windspeaker Brotherhood',
    avatarUrl: `data:image/png;base64,${tinyPng}`,
    aarPoints: 125.5,
    geneSeedTotal: 4,
    armouryDataTotal: 3,
    honorLayout: { leftColumn: [], rightColumn: [] }
  });

  assert.ok(Buffer.isBuffer(card));
  assert.equal(card.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
});
