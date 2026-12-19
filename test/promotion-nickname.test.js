'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  removePreviousTitles,
  buildPromotionNickname,
  updatePromotionNickname
} = require('../src/features/promotions/nickname');

const config = {
  rankRoles: {
    scout: 'scout',
    battleBrother: 'brother',
    veteran: 'veteran',
    bladeguardVeteran: 'bladeguard',
    sternguardVeteran: 'sternguard',
    officerSergeant: 'sergeant',
    officerVeteranSergeant: 'veteran-sergeant',
    officerLieutenant: 'lieutenant',
    officerKhan: 'khan'
  },
  auxiliaryRoles: {
    techmarines: {
      masterOfTheForge: 'iron-khan',
      forgeLord: 'forge-lord',
      seniorTechmarine: 'senior-techmarine',
      techmarine: 'techmarine',
      techAspirant: 'tech-aspirant'
    },
    chaplains: {
      voiceOfTheStorm: 'voice',
      reclusiarch: 'reclusiarch',
      seniorChaplain: 'senior-chaplain',
      chaplain: 'chaplain',
      judiciar: 'judiciar'
    },
    stormseers: {
      masterOfLore: 'chief-stormseer',
      highStormseer: 'high-stormseer',
      seniorStormseer: 'senior-stormseer',
      stormseer: 'stormseer',
      stormAspirant: 'storm-aspirant'
    },
    emchis: {
      chiefEmchi: 'chief-emchi',
      seniorEmchi: 'senior-emchi',
      emchi: 'emchi',
      emchiAspirant: 'emchi-aspirant'
    }
  },
  brotherhoodRoles: {
    spearpoint: 'first-brotherhood',
    firefist: 'second-brotherhood',
    eagle: 'third-brotherhood',
    windspeaker: 'tenth-brotherhood'
  }
};

function member(displayName, roleIds = []) {
  const calls = [];
  return {
    displayName,
    roles: { cache: new Map(roleIds.map(id => [id, { id }])) },
    calls,
    async setNickname(nickname, reason) {
      calls.push({ nickname, reason });
      this.displayName = nickname;
    }
  };
}

test('removes only recognised Zarts title prefixes and suffixes', () => {
  assert.equal(
    removePreviousTitles('Brother Edchidna [1st Br.]'),
    'Edchidna'
  );
  assert.equal(
    removePreviousTitles('[Lt.] Edchidna Khan [1st Br.]'),
    'Edchidna'
  );
  assert.equal(
    removePreviousTitles('Edchidna Khan [3rd Br]'),
    'Edchidna'
  );
  assert.equal(
    removePreviousTitles('My Custom Name'),
    'My Custom Name'
  );
});

test('builds a nickname from the member actual roles and preserves the personal name', () => {
  const target = member('Brother Edchidna [1st Br.]', ['lieutenant', 'first-brotherhood']);
  const result = buildPromotionNickname(target, config);

  assert.deepEqual(result, {
    status: 'ready',
    nickname: '[Lt.] Edchidna [1st Br.]'
  });
});

test('replaces the previous front title without changing the personal name or last title', () => {
  const target = member('Sgt. Captain Ed [2nd Br.]', [
    'veteran-sergeant',
    'second-brotherhood'
  ]);
  const result = buildPromotionNickname(target, config);

  assert.equal(result.nickname, 'Vet.Sgt. Captain Ed [2nd Br.]');
});

test('builds the Scout front title after Neophyte graduation', () => {
  const target = member('Brother Edchidna [10th Br.]', [
    'scout',
    'tenth-brotherhood'
  ]);
  const result = buildPromotionNickname(target, config);

  assert.equal(result.nickname, 'Scout Edchidna [10th Br.]');
  assert.equal(result.status, 'ready');
});

test('Khan remains a last title and can appear with a Brotherhood suffix', () => {
  const target = member('Edchidna Khan [1st Br.]', ['khan', 'first-brotherhood']);
  const result = buildPromotionNickname(target, config);

  assert.equal(result.nickname, 'Edchidna Khan [1st Br.]');
  assert.equal(result.status, 'unchanged');
});

test('uses auxiliary role labels exactly as configured for nickname titles', () => {
  const target = member('Judiciar Edchidna [3rd Br]', [
    'chaplain',
    'third-brotherhood'
  ]);
  const result = buildPromotionNickname(target, config);

  assert.equal(result.nickname, 'Lord Chaplain Edchidna [3rd Br]');
});

test('does not change nickname when multiple front-title roles are present', async () => {
  const target = member('Brother Edchidna [1st Br.]', [
    'brother',
    'lieutenant',
    'first-brotherhood'
  ]);
  const result = await updatePromotionNickname(target, config);

  assert.equal(result.status, 'multiple_front_titles');
  assert.equal(target.calls.length, 0);
});

test('updates the server nickname and reports Discord nickname failures separately', async () => {
  const target = member('Brother Edchidna [1st Br.]', ['lieutenant', 'first-brotherhood']);
  const result = await updatePromotionNickname(target, config);

  assert.equal(result.status, 'updated');
  assert.equal(target.calls[0].nickname, '[Lt.] Edchidna [1st Br.]');
  assert.match(target.calls[0].reason, /after \/promotion/);

  const failingTarget = member('Brother Edchidna [1st Br.]', ['lieutenant', 'first-brotherhood']);
  failingTarget.setNickname = async () => {
    throw new Error('Missing permissions');
  };
  const failed = await updatePromotionNickname(failingTarget, config);

  assert.equal(failed.status, 'failed');
  assert.equal(failed.error.message, 'Missing permissions');
});

test('does not create a nickname longer than Discord permits', () => {
  const target = member('Brother AnExceptionallyLongPersonalName [1st Br.]', [
    'lieutenant',
    'first-brotherhood'
  ]);
  const result = buildPromotionNickname(target, config);

  assert.equal(result.status, 'too_long');
  assert.equal(result.length > 32, true);
});
