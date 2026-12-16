'use strict';

const { Events } = require('discord.js');

const {
  getPendingRankRoleGrants,
  updateRankRoleGrant
} = require('../../database/repositories/rank-progression');

async function syncRankRoleGrant({ guild, grant, testMode = false }) {
  try {
    const member = await guild.members.fetch(String(grant.user_id));
    const role = await guild.roles.fetch(String(grant.role_id));
    if (!member || member.user.bot || !role) {
      throw new Error('Member or configured rank role could not be found.');
    }

    const additionalRole = grant.additional_role_id
      ? await guild.roles.fetch(String(grant.additional_role_id))
      : null;
    if (grant.additional_role_id && !additionalRole) {
      throw new Error(`Additional promotion role ${grant.additional_role_id} no longer exists.`);
    }
    const removalRole = grant.remove_role_id
      ? await guild.roles.fetch(String(grant.remove_role_id))
      : null;
    if (grant.remove_role_id && !removalRole) {
      throw new Error(`Promotion role to remove ${grant.remove_role_id} no longer exists.`);
    }

    // Add all required new roles before removing previous rank or affiliation roles.
    if (!member.roles.cache.has(role.id)) {
      await member.roles.add(role, `Zarts rank progression: ${grant.rank_key}`);
    }
    if (additionalRole && !member.roles.cache.has(String(additionalRole.id))) {
      await member.roles.add(
        additionalRole,
        `Zarts rank progression additional affiliation: ${grant.rank_key}`
      );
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

    if (removalRole && member.roles.cache.has(String(removalRole.id))) {
      await member.roles.remove(
        removalRole,
        `Zarts promotion replaced previous affiliation: ${grant.rank_key}`
      );
    }

    // Verify the final Discord state with a fresh member fetch before recording success.
    const verifiedMember = await guild.members.fetch({
      user: String(grant.user_id),
      force: true
    });
    const missingRankRole = !verifiedMember.roles.cache.has(String(role.id));
    const missingAdditionalRole = additionalRole &&
      !verifiedMember.roles.cache.has(String(additionalRole.id));
    const previousRoleStillPresent = grant.previous_role_id &&
      String(grant.previous_role_id) !== String(role.id) &&
      verifiedMember.roles.cache.has(String(grant.previous_role_id));
    const removalRoleStillPresent = grant.remove_role_id &&
      verifiedMember.roles.cache.has(String(grant.remove_role_id));

    if (missingRankRole || missingAdditionalRole || previousRoleStillPresent || removalRoleStillPresent) {
      throw new Error(
        'Discord role verification failed: ' +
        [
          missingRankRole ? 'rank role is missing' : null,
          missingAdditionalRole ? 'affiliation role is missing' : null,
          previousRoleStillPresent ? 'previous rank role is still present' : null,
          removalRoleStillPresent ? 'previous affiliation role is still present' : null
        ].filter(Boolean).join('; ')
      );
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

async function syncPendingRankRoles(client, guildId, userId = null, testMode = false) {
  const guild = await client.guilds.fetch(guildId);
  const grants = await getPendingRankRoleGrants(userId);
  const results = [];

  for (const grant of grants) {
    results.push(await syncRankRoleGrant({ guild, grant }));
  }
  return results;
}

function registerRankRoleSync(client, config) {
  client.once(Events.ClientReady, async () => {
    try {
      if (typeof client.waitForMemberReconciliation !== 'function') {
        console.warn('Rank role recovery skipped: member reconciliation readiness is unavailable.');
        return;
      }
      const reconciliation = await client.waitForMemberReconciliation(config.discord.guildId);
      if (reconciliation.status !== 'complete') {
        console.warn(
          'Rank role recovery skipped because startup member reconciliation was ' +
          reconciliation.status + '.'
        );
        return;
      }
      const results = await syncPendingRankRoles(client, config.discord.guildId);
      const failed = results.filter(result => result.status === 'failed').length;
      console.log(`Rank role recovery completed: ${results.length - failed} granted, ${failed} failed.`);
    } catch (error) {
      console.error('Rank role recovery could not complete:', error);
    }
  });

  client.on(Events.ShardResume, async shardId => {
    const guild = client.guilds.cache.find(item => item.shardId === shardId && item.id === config.discord.guildId);
    if (!guild) return;
    try {
      if (typeof client.waitForMemberReconciliation !== 'function') {
        console.warn('Post-reconnect rank role recovery skipped: member reconciliation readiness is unavailable.');
        return;
      }
      const reconciliation = await client.waitForMemberReconciliation(guild.id);
      if (reconciliation.status !== 'complete') {
        console.warn('Post-reconnect rank role recovery skipped because member reconciliation was ' + reconciliation.status + '.');
        return;
      }
      const results = await syncPendingRankRoles(client, guild.id);
      const failed = results.filter(result => result.status === 'failed').length;
      console.log(`Post-reconnect rank role recovery completed: ${results.length - failed} granted, ${failed} failed.`);
    } catch (error) {
      console.error('Post-reconnect rank role recovery failed:', error);
    }
  });
}

module.exports = { syncRankRoleGrant, syncPendingRankRoles, registerRankRoleSync };
