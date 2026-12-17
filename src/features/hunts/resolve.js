'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const { MessageFlags } = require('discord.js');

const { resolveHuntRewardConflict } = require('./rewards');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

function registerHuntRewardResolution(client, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'hunt-reward') return;

    try {
      if (!isCommandAllowed(interaction, permissionPolicy)) {
        await denyInteraction(interaction);
        return;
      }

      const submissionId = interaction.options.getInteger('submission_id', true);
      const target = interaction.options.getUser('member', true);
      const role = interaction.options.getRole('role', true);
      const action = interaction.options.getString('action', true);
      const reason = interaction.options.getString('reason', true);

      if (target.bot) {
        await interaction.reply({
          content: 'Bot accounts cannot receive Hunt reward roles.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const result = await resolveHuntRewardConflict({
        guild: interaction.guild,
        submissionId,
        userId: target.id,
        roleId: role.id,
        actorUserId: interaction.user.id,
        action,
        reason
      });

      if (result.status !== 'resolved') {
        await interaction.editReply({
          content: result.status === 'grant_record_not_found'
            ? 'No matching Hunt reward record was found. No role was changed.'
            : `The Hunt reward could not be resolved: ${result.status.replaceAll('_', ' ')}.`
        });
        return;
      }

      await interaction.editReply({
        content: action === 'grant'
          ? `The Hunt reward role has been granted/confirmed for <@${target.id}>. The correction has been recorded in the audit log.`
          : `The Hunt reward role has been removed under High Officer+ authorization for <@${target.id}>. The correction has been recorded in the audit log.`
      });
    } catch (error) {
      console.error('Hunt reward resolution failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'The Hunt reward resolution could not be completed.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      } else if (interaction.deferred) {
        await interaction.editReply({
          content: 'The Hunt reward resolution failed. Check the bot logs before retrying.'
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerHuntRewardResolution };
