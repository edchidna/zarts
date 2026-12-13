'use strict';

const { MAIN_RANKS, OFFICER_RANKS, AUXILIARY_DEPARTMENTS } = require('../ranks/ranks');
const { ensureMember } = require('../../database/repositories/members');
const { promoteMember } = require('../../database/repositories/promotions');
const {
  checkPromotionEligibility,
  checkAuxiliaryPromotionEligibility
} = require('../trials/eligibility');
const { syncPendingRankRoles } = require('../ranks/role-sync');
const { queueRoleAction } = require('../../database/repositories/role-actions');
const { syncPendingRoleActions } = require('../ranks/role-actions');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

function resolvePromotionRole(config, category, departmentKey, rankKey) {
  if (category === 'main') {
    const rank = MAIN_RANKS.find(item => item.key === rankKey);
    return rank ? config.rankRoles[rank.roleConfigKey] || null : null;
  }
  if (category === 'officer') {
    const rank = OFFICER_RANKS.find(item => item.key === rankKey);
    return rank ? config.rankRoles[rank.roleConfigKey] || null : null;
  }
  if (category === 'auxiliary') {
    const rank = AUXILIARY_DEPARTMENTS[departmentKey]?.find(item => item.key === rankKey);
    return rank ? config.auxiliaryRoles[departmentKey]?.[rank.roleConfigKey] || null : null;
  }
  return null;
}

function registerPromotionCommands(client, config, permissionPolicy) {
  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'promotion') return;

    try {
      if (!isCommandAllowed(interaction, permissionPolicy)) {
        await denyInteraction(interaction);
        return;
      }

      const targetUser = interaction.options.getUser('member', true);
      const subcommand = interaction.options.getSubcommand();
      const category = subcommand === 'main'
        ? 'main'
        : subcommand === 'officer'
          ? 'officer'
          : subcommand === 'auxiliary'
            ? 'auxiliary'
            : null;
      const rankKey = interaction.options.getString('rank', true);
      const departmentKey = category === 'auxiliary'
        ? interaction.options.getString('department', true)
        : null;
      const reason = interaction.options.getString('reason', false);

      if (targetUser.bot) {
        await interaction.reply({ content: 'Bot accounts cannot receive Chapter rank promotions.', ephemeral: true });
        return;
      }

      const targetMember = await interaction.guild.members.fetch(targetUser.id);
      await ensureMember(
        targetMember.id,
        interaction.guild.id,
        targetMember.joinedAt?.toISOString() || null
      );

      let eligibility;
      if (!category) {
        await interaction.reply({ content: 'Invalid promotion category.', ephemeral: true });
        return;
      }

      if (category === 'auxiliary') {
        eligibility = await checkAuxiliaryPromotionEligibility(
          targetUser.id,
          departmentKey,
          rankKey
        );
      } else {
        eligibility = await checkPromotionEligibility(targetUser.id, rankKey);
      }

      if (!eligibility.eligible) {
        await interaction.reply({
          content: [
            `**Promotion unavailable for <@${targetUser.id}>.**`,
            eligibility.reason || 'The required conditions have not been met.',
            `Current rank: ${eligibility.currentRank || 'none'}`,
            eligibility.requiredRank ? `Required rank: ${eligibility.requiredRank}` : null,
            eligibility.currentPoints !== undefined ? `Current AAR Points: ${eligibility.currentPoints}` : null,
            eligibility.requiredPoints !== undefined ? `Required AAR Points: ${eligibility.requiredPoints}` : null
          ].filter(Boolean).join('\n'),
          ephemeral: true
        });
        return;
      }

      const roleId = resolvePromotionRole(config, category, departmentKey, rankKey);
      if (!roleId) {
        await interaction.reply({
          content: 'The Discord role for this rank is not configured. No promotion was recorded.',
          ephemeral: true
        });
        return;
      }

      const previousRoleId = resolvePromotionRole(
        config,
        category,
        departmentKey,
        eligibility.currentRank
      );
      const result = await promoteMember({
        userId: targetUser.id,
        newRankKey: rankKey,
        actorUserId: interaction.user.id,
        reason,
        category,
        departmentKey,
        roleId,
        previousRoleId
      });

      if (result.status !== 'promoted') {
        await interaction.reply({
          content: `Promotion could not be completed: ${result.status.replaceAll('_', ' ')}.`,
          ephemeral: true
        });
        return;
      }

      const roleSync = await syncPendingRankRoles(client, interaction.guildId, targetUser.id);
      const targetRoleFailed = roleSync.some(item => item.status === 'failed');
      let previousRoleFailed = false;

      if (!targetRoleFailed && previousRoleId && previousRoleId !== roleId) {
        await queueRoleAction({
          userId: targetUser.id,
          roleId: previousRoleId,
          actionType: 'remove',
          reason: `Promotion to ${rankKey} replaced previous rank ${eligibility.currentRank}`
        });
        const removalResults = await syncPendingRoleActions(client, interaction.guildId, targetUser.id);
        previousRoleFailed = removalResults.some(item => item.status === 'failed');
      }

      const failed = targetRoleFailed || previousRoleFailed;
      await interaction.reply({
        content: failed
          ? `Promotion to **${rankKey.replaceAll('_', ' ')}** was recorded for <@${targetUser.id}>, but Discord could not complete every role change. Pending changes have been saved for retry.`
          : `<@${targetUser.id}> has been promoted to **${rankKey.replaceAll('_', ' ')}**.`,
        ephemeral: true,
        allowedMentions: { users: [targetUser.id] }
      });
    } catch (error) {
      console.error('Promotion command failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'The promotion could not be completed. Please try again later.',
          ephemeral: true
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerPromotionCommands, resolvePromotionRole };
