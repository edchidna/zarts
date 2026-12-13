'use strict';

const {
  getPendingRoleActions,
  updateRoleAction
} = require('../../database/repositories/role-actions');

async function applyRoleAction({ guild, action }) {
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

async function syncPendingRoleActions(client, guildId, userId = null) {
  const guild = await client.guilds.fetch(guildId);
  const actions = await getPendingRoleActions(userId);
  const results = [];
  for (const action of actions) {
    results.push(await applyRoleAction({ guild, action }));
  }
  return results;
}

function registerRoleActionSync(client, config) {
  client.once('ready', async () => {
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
