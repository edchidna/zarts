'use strict';

const {
  getPendingRankRoleGrants,
  updateRankRoleGrant
} = require('../../database/repositories/rank-progression');

async function syncRankRoleGrant({ guild, grant }) {
  try {
    const member = await guild.members.fetch(String(grant.user_id));
    const role = await guild.roles.fetch(String(grant.role_id));
    if (!member || member.user.bot || !role) {
      throw new Error('Member or configured rank role could not be found.');
    }

    if (!member.roles.cache.has(role.id)) {
      await member.roles.add(role, `Zarts rank progression: ${grant.rank_key}`);
    }

    if (
      grant.previous_role_id &&
      String(grant.previous_role_id) !== String(role.id) &&
      member.roles.cache.has(String(grant.previous_role_id))
    ) {
      const previousRole = await guild.roles.fetch(String(grant.previous_role_id));
      if (previousRole) {
        await member.roles.remove(
          previousRole,
          `Zarts rank progression replaced previous rank: ${grant.rank_key}`
        );
      }
    }

    if (grant.additional_role_id) {
      const additionalRole = await guild.roles.fetch(String(grant.additional_role_id));
      if (!additionalRole) {
        throw new Error(`Additional promotion role ${grant.additional_role_id} no longer exists.`);
      }
      if (!member.roles.cache.has(String(additionalRole.id))) {
        await member.roles.add(
          additionalRole,
          `Zarts rank progression additional affiliation: ${grant.rank_key}`
        );
      }
    }

    await updateRankRoleGrant({ id: Number(grant.id), status: 'granted' });
    return { status: 'granted', userId: String(grant.user_id), rankKey: String(grant.rank_key) };
  } catch (error) {
    await updateRankRoleGrant({
      id: Number(grant.id),
      status: 'failed',
      error: error.message
    });
    console.error(
      `Rank role reconciliation failed for member ${grant.user_id}, rank ${grant.rank_key}:`,
      error
    );
    return { status: 'failed', error: error.message };
  }
}

async function syncPendingRankRoles(client, guildId, userId = null) {
  const guild = await client.guilds.fetch(guildId);
  const grants = await getPendingRankRoleGrants(userId);
  const results = [];

  for (const grant of grants) {
    results.push(await syncRankRoleGrant({ guild, grant }));
  }
  return results;
}

function registerRankRoleSync(client, config) {
  client.once('ready', async () => {
    try {
      const results = await syncPendingRankRoles(client, config.discord.guildId);
      const failed = results.filter(result => result.status === 'failed').length;
      console.log(`Rank role recovery completed: ${results.length - failed} granted, ${failed} failed.`);
    } catch (error) {
      console.error('Rank role recovery could not complete:', error);
    }
  });
}

module.exports = { syncRankRoleGrant, syncPendingRankRoles, registerRankRoleSync };
