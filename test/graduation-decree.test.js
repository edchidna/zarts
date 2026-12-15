'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderGraduationDecree, createGraduationNonce } = require('../src/features/neophyte-trials/decree');
const { APPROVED_GRADUATION_DECREE_TEMPLATE } = require('../src/features/neophyte-trials/decree-template');

test('graduation decree substitutes graduates and the third-trial approving officer', () => {
  const rendered = renderGraduationDecree(
    'The following Neophytes are elevated: {{GRADUATES}}. Approved by {{APPROVING_OFFICER}}, {{APPROVING_OFFICER_RANK}} of {{WINDSPEAKER_BROTHERHOOD}} {{WHITE_SCARS}}.',
    ['graduate-1', 'graduate-2'],
    'approving-officer',
    'High Officer',
    'windspeaker-role',
    'white-scars-role'
  );
  assert.equal(
    rendered,
    'The following Neophytes are elevated: <@graduate-1> & <@graduate-2>. Approved by <@approving-officer>, High Officer of <@&windspeaker-role> <@&white-scars-role>.'
  );
});

test('graduation decree refuses templates missing approved placeholders', () => {
  assert.throws(
    () => renderGraduationDecree('A promotion announcement without identity placeholders.', ['graduate-1'], 'officer-1', 'High Officer', 'windspeaker-role'),
    /must include/
  );
});


test('approved Neophyte decree keeps its exact wording, paragraphs and officer signature', () => {
  const rendered = renderGraduationDecree(
    APPROVED_GRADUATION_DECREE_TEMPLATE,
    ['graduate-1', 'graduate-2'],
    'approving-officer',
    'High Officer',
    '1579874768352575740',
    '1579799438954725477'
  );

  assert.equal(rendered, [
    '**PROMOTION DECREE**',
    '',
    '**Elevation to Scout of the Windspeaker Brotherhood**',
    '',
    '<@graduate-1> & <@graduate-2>',
    '',
    'By the authority vested in the Chapter Command, and in recognition of your dedication, discipline, and perseverance, you are hereby promoted from **Neophyte to Scout** of the **<@&1579874768352575740>**.',
    '',
    'You have endured the trials of an aspirant and taken your first steps toward becoming a true son of Chogoris. Now, you shall learn the ways of the hunter, mastering stealth, reconnaissance, and the art of striking swiftly and without warning. Let the open plains be your training ground, the hunt your teacher, and the teachings of Jaghatai Khan your guide.',
    '',
    'Signed,',
    '<@approving-officer> — *High Officer* <@&1579799438954725477>',
    '',
    '***For Emperor and the Khan!***'
  ].join('\n'));
});

test('approved Neophyte decree supports a single graduate without changing the format', () => {
  const rendered = renderGraduationDecree(
    APPROVED_GRADUATION_DECREE_TEMPLATE,
    ['graduate-1'],
    'approving-officer',
    'High Officer',
    '1579874768352575740',
    '1579799438954725477'
  );

  assert.ok(rendered.includes('<@graduate-1>\n\nBy the authority'));
  assert.ok(!rendered.includes(' & '));
});

test('graduation decree nonce is stable and bounded for Discord idempotency', () => {
  const first = createGraduationNonce(12345, 'officer-1');
  const second = createGraduationNonce(12345, 'officer-1');
  const different = createGraduationNonce(12346, 'officer-1');
  assert.equal(first, second);
  assert.notEqual(first, different);
  assert.ok(first.length <= 25);
});
