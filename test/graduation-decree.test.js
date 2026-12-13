'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderGraduationDecree } = require('../src/features/neophyte-trials/decree');

test('graduation decree substitutes graduates and the third-trial approving officer', () => {
  const rendered = renderGraduationDecree(
    'The following Neophytes are elevated: {{GRADUATES}}. Approved by {{APPROVING_OFFICER}}.',
    ['graduate-1', 'graduate-2'],
    'approving-officer'
  );
  assert.equal(
    rendered,
    'The following Neophytes are elevated: <@graduate-1> and <@graduate-2>. Approved by <@approving-officer>.'
  );
});

test('graduation decree refuses templates missing approved placeholders', () => {
  assert.throws(
    () => renderGraduationDecree('A promotion announcement without identity placeholders.', ['graduate-1'], 'officer-1'),
    /must include {{GRADUATES}} and {{APPROVING_OFFICER}}/
  );
});
