'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderGraduationDecree, createGraduationNonce } = require('../src/features/neophyte-trials/decree');

test('graduation decree substitutes graduates and the third-trial approving officer', () => {
  const rendered = renderGraduationDecree(
    'The following Neophytes are elevated: {{GRADUATES}}. Approved by {{APPROVING_OFFICER}}, {{APPROVING_OFFICER_RANK}}.',
    ['graduate-1', 'graduate-2'],
    'approving-officer',
    'High Officer'
  );
  assert.equal(
    rendered,
    'The following Neophytes are elevated: <@graduate-1> and <@graduate-2>. Approved by <@approving-officer>, High Officer.'
  );
});

test('graduation decree refuses templates missing approved placeholders', () => {
  assert.throws(
    () => renderGraduationDecree('A promotion announcement without identity placeholders.', ['graduate-1'], 'officer-1', 'High Officer'),
    /must include/
  );
});

test('graduation decree nonce is stable and bounded for Discord idempotency', () => {
  const first = createGraduationNonce(12345, 'officer-1');
  const second = createGraduationNonce(12345, 'officer-1');
  const different = createGraduationNonce(12346, 'officer-1');
  assert.equal(first, second);
  assert.notEqual(first, different);
  assert.ok(first.length <= 25);
});
