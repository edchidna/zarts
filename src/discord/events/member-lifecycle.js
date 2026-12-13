'use strict';

const { Events } = require('discord.js');
const {
  ensureMember,
  deleteMemberData,
  reconcileGuildMembers,
  getMemberIdsByRank
} = require('../../database/repositories/members');
const { queueRoleAction } = require('../../database/repositories/role-actions');
const { syncPendingRoleActions } = require('../../features/ranks/role-actions');
const { inferMemberProgressionFromRoles } = require('../../features/ranks/bootstrap');

function registerMemberLifecycle(client, config) {
  const targetGuildId = String(config.discord.guildId);
  const reconcilingGuilds = new Map();
  const reconciliationResults = new Map();
  const reconciliationTasks = new Map();
  const guildQueues = new Map();

  async function queueNeophyteBaselineActions(member) {
    const baselineReason = 'New or returning member Neophyte baseline';
    const neophyteRoleId = config.rankRoles?.neophyte;
    const whiteScarsRoleId = config.rankRoles?.whiteScars;
    const rolesToClear = new Set([
      ...Object.values(config.roles || {}),
      ...Object.values(config.rankRoles || {}),
      ...Object.values(config.brotherhoodRoles || {}),
      ...Object.values(config.auxiliaryAffiliationRoles || {}),
      ...Object.values(config.auxiliaryRoles || {}).flatMap(roles =>
        Object.values(roles || {})
      )
    ].filter(roleId =>
      roleId &&
      roleId !== neophyteRoleId &&
      roleId !== whiteScarsRoleId
    ));

    if (neophyteRoleId) {
      await queueRoleAction({
        userId: member.id,
        roleId: neophyteRoleId,
        actionType: 'add',
        reason: baselineReason
      });
    }

    for (const roleId of rolesToClear) {
      await queueRoleAction({
        userId: member.id,
        roleId,
        actionType: 'remove',
        reason: baselineReason
      });
    }
  }

  function enqueueGuildOperation(guildId, operation) {
    const previous = guildQueues.get(guildId) || Promise.resolve();
    const current = previous.catch(() => {}).then(operation);
    guildQueues.set(guildId, current);
    return current.finally(() => {
      if (guildQueues.get(guildId) === current) guildQueues.delete(guildId);
    });
  }

  function queueReconciliation(guildId, operation) {
    const task = enqueueGuildOperation(guildId, operation);
    reconciliationTasks.set(guildId, task);
    task.then(
      result => {
        reconciliationResults.set(guildId, result);
        if (reconciliationTasks.get(guildId) === task) reconciliationTasks.delete(guildId);
      },
      error => {
        reconciliationResults.set(guildId, {
          status: 'failed',
          checked: 0,
          departed: 0,
          error: error.message
        });
        if (reconciliationTasks.get(guildId) === task) reconciliationTasks.delete(guildId);
      }
    );
    return task;
  }

  client.on(Events.GuildMemberAdd, async member => {
    if (member.guild.id !== targetGuildId || member.user.bot) return;
    try {
      await enqueueGuildOperation(member.guild.id, async () => {
        const memberState = await ensureMember(
          member.id,
          member.guild.id,
          member.joinedAt?.toISOString() || new Date().toISOString()
        );

        if (memberState.created || memberState.rejoined) {
          await queueNeophyteBaselineActions(member);
          await syncPendingRoleActions(client, member.guild.id, member.id);
        }

        console.log('Registered returning/new member ' + member.id + ' as a Neophyte baseline.');
      });
    } catch (error) {
      console.error(`Could not register joining member ${member.id}:`, error);
    }
  });

  client.on(Events.GuildMemberRemove, async member => {
    if (member.guild.id !== targetGuildId) return;
    try {
      await enqueueGuildOperation(member.guild.id, async () => {
        const deleted = await deleteMemberData(member.id);
        console.log(
          deleted
            ? `Deleted Chapter records for departing member ${member.id}.`
            : `No Chapter member record existed for departing member ${member.id}.`
        );
      });
    } catch (error) {
      console.error(
        `Member departure cleanup failed for ${member.id}; transaction rolled back:`,
        error
      );
    }
  });

  async function reconcileGuild(guild, readyClient, trigger) {
    if (reconcilingGuilds.has(guild.id)) {
      return reconcilingGuilds.get(guild.id);
    }

    const reconciliation = (async () => {
      // A failed or apparently incomplete fetch is never treated as proof
      // that absent database members have departed.
      const fetchedMembers = await guild.members.fetch();
      if (
        !fetchedMembers ||
        fetchedMembers.size === 0 ||
        (Number.isInteger(guild.memberCount) &&
          fetchedMembers.size < guild.memberCount)
      ) {
        console.warn(
          `Skipping member reconciliation for guild ${guild.id}: member fetch was incomplete.`
        );
        return { status: 'incomplete', checked: 0, departed: 0 };
      }

      const humanMembers = [...fetchedMembers.values()].filter(member => !member.user.bot);
      const rejoinedIds = new Set();
      for (const member of humanMembers) {
        const progression = inferMemberProgressionFromRoles(member, config);
        for (const warning of progression.warnings) {
          console.warn('[Zarts member bootstrap] ' + warning);
        }
        const memberState = await ensureMember(
          member.id,
          guild.id,
          member.joinedAt?.toISOString() || null,
          progression
        );
        if (memberState.rejoined) {
          rejoinedIds.add(member.id);
          await queueNeophyteBaselineActions(member);
        }
      }

      const neophyteRoleId = config.rankRoles.neophyte;
      if (neophyteRoleId) {
        const neophyteIds = await getMemberIdsByRank(guild.id, 'neophyte');
        const humanById = new Map(humanMembers.map(member => [member.id, member]));
        for (const userId of neophyteIds) {
          if (rejoinedIds.has(userId)) continue;
          const member = humanById.get(userId);
          if (member && !member.roles.cache.has(neophyteRoleId)) {
            await queueRoleAction({
              userId,
              roleId: neophyteRoleId,
              actionType: 'add',
              reason: 'Neophyte role reconciliation'
            });
          }
        }
      }

      const result = await reconcileGuildMembers(
        guild.id,
        humanMembers.map(member => member.id)
      );
      const roleActions = await syncPendingRoleActions(readyClient, guild.id);
      console.log(
        `Member reconciliation (${trigger}) for guild ${guild.id}: checked ${result.checked}, removed ${result.departed} departed record(s); ${roleActions.filter(item => item.status === 'completed').length} role action(s) completed.`
      );
      return { status: 'complete', ...result };
    })();

    reconcilingGuilds.set(guild.id, reconciliation);
    try {
      const result = await reconciliation;
      reconciliationResults.set(guild.id, result);
      return result;
    } catch (error) {
      reconciliationResults.set(guild.id, {
        status: 'failed',
        checked: 0,
        departed: 0,
        error: error.message
      });
      throw error;
    } finally {
      reconcilingGuilds.delete(guild.id);
    }
  }

  async function waitForMemberReconciliation(guildId) {
    const scheduled = reconciliationTasks.get(guildId);
    if (scheduled) return scheduled;
    const active = reconcilingGuilds.get(guildId);
    if (active) return active;
    return reconciliationResults.get(guildId) || { status: 'not_started' };
  }

  client.once(Events.ClientReady, async readyClient => {
    try {
      await queueReconciliation(targetGuildId, async () => {
        const guild = readyClient.guilds.cache.get(targetGuildId) ||
          await readyClient.guilds.fetch(targetGuildId);
        return reconcileGuild(guild, readyClient, 'startup');
      });
    } catch (error) {
      console.error(
        `Member reconciliation failed for configured guild ${targetGuildId}; no absence-based deletion was performed:`,
        error
      );
    }
  });

  // Gateway resumes can occur without another ClientReady event. Recheck
  // only the configured Chapter guild when its shard resumes.
  client.on(Events.ShardResume, async shardId => {
    try {
      await queueReconciliation(targetGuildId, async () => {
        const guild = client.guilds.cache.get(targetGuildId) ||
          await client.guilds.fetch(targetGuildId);
        if (guild.shardId !== shardId) return { status: 'not_resumed', checked: 0, departed: 0 };
        return reconcileGuild(guild, client, 'gateway resume');
      });
    } catch (error) {
      console.error(
        `Post-reconnect member reconciliation failed for configured guild ${targetGuildId}; no absence-based deletion was performed:`,
        error
      );
    }
  });

  client.waitForMemberReconciliation = waitForMemberReconciliation;
}

module.exports = { registerMemberLifecycle };
