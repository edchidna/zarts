'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const { MessageFlags } = require('discord.js');

const { ensureMemberFromDiscord } = require('../ranks/bootstrap');
const { adjustAarPoints } = require('../../database/repositories/points');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');
const { refreshLeaderboard } = require('../leaderboard/refresh');

function formatPoints(value) {
  return Number(value.toFixed(2)).toString();
}

function registerAarPointCommands(client, config, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'aarpoint') return;

    try {
      if (!isCommandAllowed(interaction, permissionPolicy)) {
        await denyInteraction(interaction);
        return;
      }

      if (!interaction.guild) {
        await interaction.reply({
          content: 'AAR Points can only be managed inside the Chapter server.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const subcommand = interaction.options.getSubcommand();
      if (!['add', 'deduct'].includes(subcommand)) {
        await interaction.reply({
          content: 'Choose either add or deduct.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const target = interaction.options.getUser('member', true);
      if (target.bot) {
        await interaction.reply({
          content: 'Bot accounts cannot receive AAR Points.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const amount = interaction.options.getNumber('amount', true);
      if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount * 2)) {
        await interaction.reply({
          content: 'Enter a positive AAR Points amount in 0.5-point increments.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const reason = interaction.options.getString('reason', true).trim();
      if (!reason) {
        await interaction.reply({
          content: 'A reason is required for every AAR Points adjustment.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const member = await interaction.guild.members.fetch(target.id);
      if (!member || member.user.bot) {
        await interaction.reply({
          content: 'The selected account is not an active human Chapter member.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      await ensureMemberFromDiscord(member, config);

      const delta = subcommand === 'add' ? amount : -amount;
      const result = await adjustAarPoints({
        userId: member.id,
        points: delta,
        reason,
        actorUserId: interaction.user.id
      });

      const appliedDelta = result.appliedPoints;
      const previousTotal = result.total - appliedDelta;
      const adjustmentMessage = appliedDelta === 0
        ? 'No AAR Points were awarded to <@' + member.id + '> because this account is designated as the Isolated User.'
        : 'AAR Points ' + (appliedDelta > 0 ? 'added to' : 'deducted from') + ' <@' + member.id + '>.';
      await interaction.reply({
        content: [
          adjustmentMessage,
          '**Requested adjustment:** ' + (delta > 0 ? '+' : '') + formatPoints(delta) + ' AAR Points',
          '**Actual adjustment:** ' + (appliedDelta > 0 ? '+' : '') + formatPoints(appliedDelta) + ' AAR Points',
          '**Previous total:** ' + formatPoints(previousTotal),
          '**New total:** ' + formatPoints(result.total),
          '**Reason:** ' + reason
        ].join('\n'),
        allowedMentions: { parse: [] }
      });

      try {
        await refreshLeaderboard(client, config);
      } catch (error) {
        console.error('Leaderboard refresh after manual AAR Points adjustment failed:', error);
      }
    } catch (error) {
      console.error('AAR Points management command failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'The AAR Points adjustment could not be completed. No success was reported.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerAarPointCommands, formatPoints };
