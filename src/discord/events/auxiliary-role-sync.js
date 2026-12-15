'use strict';

const { Events } = require('discord.js');
const { execute } = require('../../database/client');

function getAuxiliaryRoleIds(config) {
  const affiliationIds = Object.values(config.auxiliaryAffiliationRoles || {});
  const rankIds = Object.values(config.auxiliaryRoles || {})
    .flatMap(departmentRoles => Object.values(departmentRoles || {}));
  return [...new Set([...affiliationIds, ...rankIds].filter(Boolean).map(String))];
}

function hasAnyAuxiliaryRole(member, config) {
  const roleIds = getAuxiliaryRoleIds(config);
  return roleIds.some(roleId => member.roles.cache.has(roleId));
}

function registerAuxiliaryRoleSync(client, config) {
  const targetGuildId = String(config.discord.guildId);

  client.on(Events.GuildMemberUpdate, async (_oldMember, newMember) => {
    if (
      newMember.guild.id !== targetGuildId ||
      newMember.user.bot ||
      hasAnyAuxiliaryRole(newMember, config)
    ) return;

    try {
      await execute({
        sql: `
          UPDATE members
          SET auxiliary_department_key = NULL,
              auxiliary_rank_key = NULL,
              updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ? AND guild_id = ?
            AND (
              auxiliary_department_key IS NOT NULL OR
              auxiliary_rank_key IS NOT NULL
            )
        `,
        args: [newMember.id, newMember.guild.id]
      });
    } catch (error) {
      console.error(
        `Could not clear stale Auxiliary progression for member ${newMember.id}:`,
        error
      );
    }
  });
}

module.exports = {
  getAuxiliaryRoleIds,
  hasAnyAuxiliaryRole,
  registerAuxiliaryRoleSync
};
