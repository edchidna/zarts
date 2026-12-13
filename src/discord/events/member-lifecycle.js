'use strict';

const {
  Events,
  GatewayIntentBits
} = require('discord.js');
const {
  ensureMember,
  deleteMemberData,
  reconcileGuildMembers,
  getMemberIdsByRank
} = require('../../database/repositories/members');
const { queueRoleAction } = require('../../database/repositories/role-actions');
const { syncPendingRoleActions } = require('../../features/ranks/role-actions');

function registerMemberLifecycle(client, config) {
  client.on(Events.GuildMemberAdd, async member => {
    if (member.user.bot) return;
    try {
      await ensureMember(
        member.id,
        member.guild.id,
        member.joinedAt?.toISOString() || new Date().toISOString()
      );
      const neophyteRoleId = config.rankRoles.neophyte;
      if (neophyteRoleId && !member.roles.cache.has(neophyteRoleId)) {
        await queueRoleAction({
          userId: member.id,
          roleId: neophyteRoleId,
          actionType: 'add',
          reason: 'New or returning member Neophyte baseline'
        });
        await syncPendingRoleActions(client, member.guild.id, member.id);
      }
      console.log('Registered returning/new member ' + member.id + ' as a Neophyte baseline.');
    } catch (error) {
      console.error(`Could not register joining member ${member.id}:`, error);
    }
  });

  client.on(Events.GuildMemberRemove, async member => {
    try {
      const deleted = await deleteMemberData(member.id);
      console.log(
        deleted
          ? `Deleted Chapter records for departing member ${member.id}.`
          : `No Chapter member record existed for departing member ${member.id}.`
      );
    } catch (error) {
      console.error(
        `Member departure cleanup failed for ${member.id}; transaction rolled back:`,
        error
      );
    }
  });

  client.once(Events.ClientReady, async readyClient => {
    for (const guild of readyClient.guilds.cache.values()) {
      try {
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
          continue;
        }

        const humanMembers = [...fetchedMembers.values()].filter(member => !member.user.bot);
        for (const member of humanMembers) {
          await ensureMember(
            member.id,
            guild.id,
            member.joinedAt?.toISOString() || null
          );
        }

        const neophyteRoleId = config.rankRoles.neophyte;
        if (neophyteRoleId) {
          const neophyteIds = await getMemberIdsByRank(guild.id, 'neophyte');
          const humanById = new Map(humanMembers.map(member => [member.id, member]));
          for (const userId of neophyteIds) {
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
          `Member reconciliation for guild ${guild.id}: checked ${result.checked}, removed ${result.departed} departed record(s); ${roleActions.filter(item => item.status === 'completed').length} role action(s) completed.`
        );
      } catch (error) {
        console.error(
          `Member reconciliation failed for guild ${guild.id}; no absence-based deletion was performed:`,
          error
        );
      }
    }
  });
}

module.exports = { registerMemberLifecycle };
