'use strict';

const { Events } = require('discord.js');

const {
  getPendingRoleActions,
  updateRoleAction
} = require('../../database/repositories/role-actions');

async function applyRoleAction({ guild, action, testMode = false }) {
  if (testMode || process.env.ZARTS_TEST_MODE?.trim().toLowerCase() === 'true') return { status: 'blocked_test_mode', userId: String(action.user_id), actionType: action.action_type };
  try {
    const member = await guild.members.fetch(String(action.user_id));
    const role = await guild.roles.fetch(String(action.role_id));
    if (!member || member.user.bot || !role) {
      throw new Error('Member or configured Discord role could not be found.');
    }

    const hasRole = member.roles.cache.has(role.id);
    if (action.action_type === 'add' && !hasRole) {
      await member.roles.add(role, action.reason);
    } else if (action.action_type === 'remove' && hasRole) {
      await member.roles.remove(role, action.reason);
    }

    await updateRoleAction({ id: Number(action.id), status: 'completed' });
    return { status: 'completed', userId: String(action.user_id), actionType: action.action_type };
  } catch (error) {
    await updateRoleAction({
      id: Number(action.id),
      status: 'failed',
      error: error.message
    });
    console.error('Chapter role reconciliation action failed:', error);
    return { status: 'failed', error: error.message };
  }
}

async function syncPendingRoleActions(client, guildId, userId = null, testMode = false) {
  if (testMode || process.env.ZARTS_TEST_MODE?.trim().toLowerCase() === 'true') return [];
  const guild = await client.guilds.fetch(guildId);
  const actions = await getPendingRoleActions(userId);
  const groups = new Map();

  for (const action of actions) {
    const groupKey = `${action.user_id}:${action.reason}`;
    if (!groups.has(groupKey)) groups.set(groupKey, []);
    groups.get(groupKey).push(action);
  }

  const results = [];
  for (const groupedActions of groups.values()) {
    const addActions = groupedActions.filter(action => action.action_type === 'add');
    const removeActions = groupedActions.filter(action => action.action_type === 'remove');
    let requiredRoleAddFailed = false;

    for (const action of addActions) {
      const result = await applyRoleAction({ guild, action });
      results.push(result);
      if (result.status !== 'completed') requiredRoleAddFailed = true;
    }

    if (requiredRoleAddFailed) {
      for (const action of removeActions) {
        results.push({
          status: 'deferred',
          userId: String(action.user_id),
          actionType: 'remove',
          reason: 'A required role addition in the same workflow has not completed.'
        });
      }
      continue;
    }

    for (const action of removeActions) {
      results.push(await applyRoleAction({ guild, action }));
    }
  }

  return results;
}

function registerRoleActionSync(client, config) {
  client.once(Events.ClientReady, async () => {
    try {
      const results = await syncPendingRoleActions(client, config.discord.guildId);
      const failed = results.filter(result => result.status === 'failed').length;
      console.log(`Chapter role action recovery completed: ${results.length - failed} completed, ${failed} failed.`);
    } catch (error) {
      console.error('Chapter role action recovery could not complete:', error);
    }
  });
}

module.exports = {
  applyRoleAction,
  syncPendingRoleActions,
  registerRoleActionSync
};
