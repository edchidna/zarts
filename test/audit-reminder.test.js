'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  restrictPrivateThreadMembers
} = require('../src/jobs/audit-reminder');

test('monthly audit reminder removes every thread member outside the authorized list', async () => {
  const members = new Set(['admin-user', 'great-khan', 'high-officer', 'bot-user']);
  const removed = [];

  const thread = {
    members: {
      fetch: async () => new Map([...members].map(id => [id, { id }])),
      remove: async id => {
        removed.push(id);
        members.delete(id);
      }
    }
  };

  const count = await restrictPrivateThreadMembers(
    thread,
    ['admin-user', 'great-khan', 'bot-user']
  );

  assert.equal(count, 1);
  assert.deepEqual(removed, ['high-officer']);
  assert.deepEqual([...members].sort(), ['admin-user', 'bot-user', 'great-khan']);
});

test('monthly audit reminder fails closed when private thread membership cannot be checked', async () => {
  await assert.rejects(
    () => restrictPrivateThreadMembers({ members: {} }, ['admin-user']),
    /cannot be verified or restricted/
  );
});
