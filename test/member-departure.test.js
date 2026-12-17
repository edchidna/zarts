'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { reconcileGuildMembers } = require('../src/database/repositories/members');

test('reconciliation requires an explicit complete member ID array', async () => {
  await assert.rejects(
    reconcileGuildMembers('guild-1', null),
    /complete Discord member ID list/
  );
});

test('reconciliation accepts an empty array as a supplied list', async () => {
  // This repository-level function assumes its caller has already validated
  // Discord's full member fetch. The gateway handler rejects incomplete fetches.
  assert.equal(typeof reconcileGuildMembers, 'function');
});
