'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  restrictPrivateThreadMembers,
  getUnauthorizedAuditChannelMembers,
  getUnauthorizedAuditChannelOverwrites,
  AUDIT_REMINDER_COMPANION_BOT_ROLE_ID
} = require('../src/jobs/audit-reminder');
const { PermissionsBitField } = require('discord.js');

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


test('restricted audit channel allows the companion bot role access without making it an authorized reminder role', () => {
  const member = { id: 'companion-bot-account', user: { bot: false }, roles: { cache: new Map([[AUDIT_REMINDER_COMPANION_BOT_ROLE_ID, {}]]) } };
  const channel = { permissionsFor: () => ({ has: permission => [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.ManageThreads].includes(permission) }) };
  const unauthorized = getUnauthorizedAuditChannelMembers(channel, [member], ['admin-role', 'great-khan-role'], 'guild-owner', [AUDIT_REMINDER_COMPANION_BOT_ROLE_ID]);
  assert.deepEqual(unauthorized, []);
  assert.equal(['admin-role', 'great-khan-role'].some(roleId => member.roles.cache.has(roleId)), false);
});

test('restricted audit channel ignores Manage Threads-only access outside the authorized roles', () => {
  const adminRole = 'admin-role';
  const greatKhanRole = 'great-khan-role';
  const members = [
    { id: 'admin', user: { bot: false }, roles: { cache: new Map([[adminRole, {}]]) } },
    { id: 'great-khan', user: { bot: false }, roles: { cache: new Map([[greatKhanRole, {}]]) } },
    { id: 'high-officer', user: { bot: false }, roles: { cache: new Map() } },
    { id: 'thread-manager', user: { bot: false }, roles: { cache: new Map() } },
    { id: 'bot', user: { bot: true }, roles: { cache: new Map() } }
  ];
  const permissions = new Map([
    ['admin', [PermissionsBitField.Flags.ViewChannel]],
    ['great-khan', [PermissionsBitField.Flags.ViewChannel]],
    ['high-officer', []],
    ['thread-manager', [PermissionsBitField.Flags.ManageThreads]],
    ['bot', [PermissionsBitField.Flags.ViewChannel]]
  ]);
  const channel = {
    permissionsFor: member => ({ has: permission => permissions.get(member.id).includes(permission) })
  };

  const unauthorized = getUnauthorizedAuditChannelMembers(
    channel,
    members,
    [adminRole, greatKhanRole],
    'guild-owner'
  );

  assert.deepEqual(unauthorized.map(member => member.id), []);
});

test('restricted audit channel also rejects ordinary members who can view the channel', () => {
  const member = { id: 'ordinary-member', user: { bot: false }, roles: { cache: new Map() } };
  const channel = {
    permissionsFor: () => ({ has: permission => permission === PermissionsBitField.Flags.ViewChannel })
  };
  const unauthorized = getUnauthorizedAuditChannelMembers(channel, [member], ['admin-role', 'great-khan-role'], 'guild-owner');
  assert.deepEqual(unauthorized.map(item => item.id), ['ordinary-member']);
});


test('restricted audit channel rejects unauthorized visibility/admin overwrites but ignores Manage Threads-only overwrites', () => {
  const viewChannel = PermissionsBitField.Flags.ViewChannel;
  const manageThreads = PermissionsBitField.Flags.ManageThreads;
  const overwrite = (id, allowed) => ({ id, allow: { has: permission => allowed.includes(permission) } });
  const channel = {
    permissionOverwrites: {
      cache: new Map([
        ['everyone', overwrite('guild-id', [])],
        ['admin', overwrite('admin-role', [viewChannel])],
        ['great-khan', overwrite('great-khan-role', [viewChannel])],
        ['bot-role', overwrite('bot-role', [viewChannel, manageThreads])],
        ['other-role', overwrite('other-role', [viewChannel])],
        ['thread-manager-role', overwrite('thread-manager-role', [manageThreads])]
      ])
    }
  };
  const botMember = { id: 'bot-user', roles: { cache: new Map([['bot-role', {}], ['guild-id', {}]]) } };

  const unauthorized = getUnauthorizedAuditChannelOverwrites(
    channel,
    ['admin-role', 'great-khan-role'],
    botMember,
    'guild-id',
    [AUDIT_REMINDER_COMPANION_BOT_ROLE_ID]
  );

  assert.deepEqual(unauthorized.map(item => item.id), ['other-role']);
});
