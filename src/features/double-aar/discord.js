'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const { MessageFlags } = require('discord.js');

const { startDoubleAarEvent, stopDoubleAarEvent, getActiveDoubleAarEvent } = require('../../database/repositories/double-aar');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

function toUnixTimestamp(value) {
  const normalized = String(value).includes('T')
    ? String(value)
    : `${String(value).replace(' ', 'T')}Z`;
  return Math.floor(new Date(normalized).getTime() / 1000);
}

function registerDoubleAarCommands(client, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'double-aarpoints') return;

    try {
      if (!isCommandAllowed(interaction, permissionPolicy)) {
        await denyInteraction(interaction);
        return;
      }

      const subcommand = interaction.options.getSubcommand();
      if (subcommand === 'start') {
        const durationHours = interaction.options.getInteger('duration_hours', true);
        const result = await startDoubleAarEvent({
          actorUserId: interaction.user.id,
          durationHours
        });

        if (result.status === 'already_active') {
          const active = await getActiveDoubleAarEvent();
          await interaction.reply({
            content: active
              ? `Double AAR Points is already active until <t:${toUnixTimestamp(active.expires_at)}:F>.`
              : 'A Double AAR Points event is already active.',
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        const expiresAt = toUnixTimestamp(result.event.expires_at);
        await interaction.reply({
          content: `**Double AAR Points is now active!**\nActivated by <@${interaction.user.id}>.\nExpires <t:${expiresAt}:F> (<t:${expiresAt}:R>).\nEligible AARs and Hunts submitted during this event will retain their doubled scoring eligibility even if reviewed after the event ends.`,
          allowedMentions: { users: [interaction.user.id] }
        });
        return;
      }

      if (subcommand === 'stop') {
        const result = await stopDoubleAarEvent(interaction.user.id);
        await interaction.reply({
          content: result.status === 'stopped'
            ? `Double AAR Points has been stopped by <@${interaction.user.id}>.`
            : 'There is no active Double AAR Points event to stop.',
          allowedMentions: { users: [interaction.user.id] }
        });
      }
    } catch (error) {
      console.error('Double AAR Points command failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'The Double AAR Points command could not be completed.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerDoubleAarCommands, toUnixTimestamp };
