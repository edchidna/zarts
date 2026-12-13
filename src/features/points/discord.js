'use strict';

const { ensureMember } = require('../../database/repositories/members');
const { adjustAarPoints } = require('../../database/repositories/points');
const { refreshLeaderboard } = require('../leaderboard/refresh');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

function formatPoints(value) {
  return Number(value.toFixed(2)).toString();
}

function registerAarPointCommands(client, config, permissionPolicy) {
  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'aarpoint') return;

    try {
      if (!isCommandAllowed(interaction, permissionPolicy)) {
        await denyInteraction(interaction);
        return;
      }

      if (!interaction.guild) {
        await interaction.reply({
          content: 'AAR Points can only be managed inside the Chapter server.',
          ephemeral: true
        });
        return;
      }

      const subcommand = interaction.options.getSubcommand();
      if (!['add', 'deduct'].includes(subcommand)) {
        await interaction.reply({
          content: 'Choose either add or deduct.',
          ephemeral: true
        });
        return;
      }

      const target = interaction.options.getUser('member', true);
      if (target.bot) {
        await interaction.reply({
          content: 'Bot accounts cannot receive AAR Points.',
          ephemeral: true
        });
        return;
      }

      const amount = interaction.options.getNumber('amount', true);
      if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount * 2)) {
        await interaction.reply({
          content: 'Enter a positive AAR Points amount in 0.5-point increments.',
          ephemeral: true
        });
        return;
      }

      const reason = interaction.options.getString('reason', true).trim();
      if (!reason) {
        await interaction.reply({
          content: 'A reason is required for every AAR Points adjustment.',
          ephemeral: true
        });
        return;
      }

      const member = await interaction.guild.members.fetch(target.id);
      if (!member || member.user.bot) {
        await interaction.reply({
          content: 'The selected account is not an active human Chapter member.',
          ephemeral: true
        });
        return;
      }

      await ensureMember(
        member.id,
        interaction.guild.id,
        member.joinedAt?.toISOString() || null
      );

      const delta = subcommand === 'add' ? amount : -amount;
      const result = await adjustAarPoints({
        userId: member.id,
        points: delta,
        reason,
        actorUserId: interaction.user.id
      });

      const previousTotal = result.total - delta;
      await interaction.reply({
        content: [
          'AAR Points ' + (subcommand === 'add' ? 'added to' : 'deducted from') + ' <@' + member.id + '>.',
          '**Adjustment:** ' + (delta > 0 ? '+' : '') + formatPoints(delta) + ' AAR Points',
          '**Previous total:** ' + formatPoints(previousTotal),
          '**New total:** ' + formatPoints(result.total),
          '**Reason:** ' + reason
        ].join('\n'),
        ephemeral: true,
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
          ephemeral: true
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerAarPointCommands, formatPoints };
