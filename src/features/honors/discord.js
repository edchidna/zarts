'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const { MessageFlags } = require('discord.js');

const {
  getHonorByKey,
  getActiveHonorAwards,
  listHonors,
  giveHonor,
  revokeHonor,
  getMemberHonorHistory,
  renameHonor,
  setHonorLayout
} = require('../../database/repositories/honors');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

function honorLabel(honor) {
  return honor.display_name?.trim() || `Honor ${honor.display_order}`;
}

function registerHonorCommands(client, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'honor') return;

    try {
      if (!isCommandAllowed(interaction, permissionPolicy)) {
        await denyInteraction(interaction);
        return;
      }

      const subcommand = interaction.options.getSubcommand();
      if (subcommand === 'give') {
        const target = interaction.options.getUser('member', true);
        const honorKey = interaction.options.getString('honor', true);
        if (target.bot) {
          await interaction.reply({ content: 'Bot accounts cannot receive Honors.', flags: MessageFlags.Ephemeral });
          return;
        }

        const honor = await getHonorByKey(honorKey);
        if (!honor) {
          await interaction.reply({ content: 'That Honor slot does not exist.', flags: MessageFlags.Ephemeral });
          return;
        }

        try {
          await interaction.guild.members.fetch(target.id);
        } catch {
          await interaction.reply({
            content: 'Only current Chapter members can receive Honors.',
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        const result = await giveHonor({
          honorKey,
          userId: target.id,
          actorUserId: interaction.user.id
        });
        await interaction.reply({
          content: result.status === 'awarded'
            ? `<@${target.id}> has been awarded **${honorLabel(honor)}**.`
            : `<@${target.id}> already holds an active **${honorLabel(honor)}** award.`,
          allowedMentions: { users: [target.id] }
        });
        return;
      }

      if (subcommand === 'remove') {
        const target = interaction.options.getUser('member', true);
        const honorKey = interaction.options.getString('honor', true);
        const honor = await getHonorByKey(honorKey);
        if (!honor) {
          await interaction.reply({ content: 'That Honor slot does not exist.', flags: MessageFlags.Ephemeral });
          return;
        }

        const result = await revokeHonor({
          honorKey,
          userId: target.id,
          actorUserId: interaction.user.id
        });
        await interaction.reply({
          content: result.status === 'revoked'
            ? `The most recent active **${honorLabel(honor)}** award for <@${target.id}> has been revoked.`
            : `<@${target.id}> does not have an active **${honorLabel(honor)}** award.`,
          allowedMentions: { users: [target.id] }
        });
        return;
      }

      if (subcommand === 'list') {
        const [slots, activeAwards] = await Promise.all([
          listHonors(),
          getActiveHonorAwards()
        ]);
        const content = slots.map(slot => {
          const recipients = activeAwards
            .filter(award => award.honor_key === slot.honor_key)
            .map(award => `<@${award.user_id}>`);
          return `**${honorLabel(slot)}** — ${recipients.length ? recipients.join(', ') : 'No active awards'}`;
        }).join('\n');

        await interaction.reply({
          content: content || 'No Honor slots are configured.',
          flags: MessageFlags.Ephemeral,
          allowedMentions: { parse: [] }
        });
        return;
      }

      if (subcommand === 'history') {
        const target = interaction.options.getUser('member', false) || interaction.user;
        const history = await getMemberHonorHistory(target.id);
        const content = history.length
          ? history.map(item => {
              const state = Number(item.active) === 1 ? 'Active' : `Revoked ${item.revoked_at || ''}`;
              const label = item.display_name?.trim() || item.honor_key;
              return `Award #${item.award_id} — **${label}** — ${state} — Awarded ${item.awarded_at}`;
            }).join('\n')
          : 'No Honor history found.';

        await interaction.reply({
          content: `**Honor History — <@${target.id}>**\n${content}`,
          flags: MessageFlags.Ephemeral,
          allowedMentions: { parse: [] }
        });
        return;
      }

      if (subcommand === 'rename') {
        const honorKey = interaction.options.getString('honor', true);
        const displayName = interaction.options.getString('name', true);
        const renamed = await renameHonor(honorKey, displayName, interaction.user.id);
        await interaction.reply({
          content: renamed ? `Honor slot ${honorKey} is now named **${displayName}**.` : 'That Honor slot does not exist.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      if (subcommand === 'layout') {
        const mode = interaction.options.getString('mode', true);
        await setHonorLayout(mode, interaction.user.id);
        await interaction.reply({
          content: `Honor layout mode set to **${mode}**.`,
          flags: MessageFlags.Ephemeral
        });
      }
    } catch (error) {
      console.error('Honor command failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'The Honor command could not be completed.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerHonorCommands, honorLabel };
