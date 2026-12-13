'use strict';

const {
  Events,
  GatewayIntentBits
} = require('discord.js');
const {
  ensureMember,
  deleteMemberData,
  reconcileGuildMembers
} = require('../../database/repositories/members');

function registerMemberLifecycle(client) {
  client.on(Events.GuildMemberAdd, async member => {
    if (member.user.bot) return;
    try {
      await ensureMember(
        member.id,
        member.guild.id,
        member.joinedAt?.toISOString() || new Date().toISOString()
      );
      console.log(`Registered returning/new member ${member.id} as a Neophyte baseline.`);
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

        const result = await reconcileGuildMembers(
          guild.id,
          humanMembers.map(member => member.id)
        );
        console.log(
          `Member reconciliation for guild ${guild.id}: checked ${result.checked}, removed ${result.departed} departed record(s).`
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
