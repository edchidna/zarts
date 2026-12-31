'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { AttachmentBuilder, EmbedBuilder, MessageFlags } = require('discord.js');

const { registerInteractionHandler } = require('../../discord/interaction-router');
const {
  getHonorByKey,
  getActiveHonorAwards,
  getMemberActiveHonorCount,
  getMemberActiveHonorInsigniaCount,
  listHonors,
  giveHonor,
  revokeHonor,
  getMemberHonorHistory,
  renameHonor,
  setHonorLayout
} = require('../../database/repositories/honors');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

const HONOR_ICON_DIRECTORY = path.resolve(__dirname, '../../../assets/honors');

function honorLabel(honor) {
  return honor.display_name?.trim() || `Honor ${honor.display_order}`;
}

function getHonorIconAttachment(honor) {
  if (!honor?.icon_url) return null;

  const iconPath = path.resolve(__dirname, '../../..', honor.icon_url);
  if (!iconPath.startsWith(`${HONOR_ICON_DIRECTORY}${path.sep}`) || !fs.existsSync(iconPath)) {
    return null;
  }

  const fileName = path.basename(iconPath);
  return {
    file: new AttachmentBuilder(iconPath, { name: fileName }),
    thumbnail: `attachment://${fileName}`
  };
}

async function handleHonorAutocomplete(interaction, permissionPolicy) {
  if (!interaction.isAutocomplete() || interaction.commandName !== 'honor') return false;

  const subcommand = interaction.options.getSubcommand(false);
  const focused = interaction.options.getFocused().toLocaleLowerCase();
  const isReclusiam = permissionPolicy.canGivePuritySeal(interaction.member);
  const canManageHonors = permissionPolicy.canManageHonorAwards(interaction.member);
  const canManageSettings = permissionPolicy.canManageHonorSettings(interaction.member);

  let allowed = [];
  if (isReclusiam) {
    if (subcommand === 'give') {
      allowed = (await listHonors()).filter(honor => honor.honor_key === 'honor_2');
    }
  } else if (subcommand === 'give' && canManageHonors) {
    allowed = await listHonors();
  } else if (['remove', 'history', 'list'].includes(subcommand) && canManageHonors) {
    allowed = await listHonors();
  } else if (['rename', 'layout'].includes(subcommand) && canManageSettings) {
    allowed = await listHonors();
  }

  await interaction.respond(
    allowed
      .filter(honor => honorLabel(honor).toLocaleLowerCase().includes(focused))
      .slice(0, 25)
      .map(honor => ({ name: honorLabel(honor), value: honor.honor_key }))
  );
  return true;
}

function registerHonorCommands(client, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    if (await handleHonorAutocomplete(interaction, permissionPolicy)) return;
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
        if (!honor || Number(honor.display_order) < 1 || Number(honor.display_order) > 8) {
          await interaction.reply({ content: 'That Honor is not currently available.', flags: MessageFlags.Ephemeral });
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

        await interaction.deferReply({ flags: MessageFlags.Ephemeral });

        await giveHonor({
          honorKey,
          userId: target.id,
          actorUserId: interaction.user.id
        });

        let totalHonors = 'Unavailable';
        try {
          totalHonors = String(await getMemberActiveHonorCount(target.id));
        } catch (error) {
          console.error('Could not retrieve the member Honor count after saving an award:', error);
        }

        let honorInsigniaCount = 'Unavailable';
        try {
          honorInsigniaCount = `${await getMemberActiveHonorInsigniaCount(target.id, honorKey)}x`;
        } catch (error) {
          console.error('Could not retrieve the member Honor Insignia count after saving an award:', error);
        }

        const embed = new EmbedBuilder()
          .setTitle(honorLabel(honor))
          .setDescription(honor.description || '')
          .addFields(
            { name: 'Recipient', value: `<@${target.id}>`, inline: true },
            { name: 'Honor Insignia', value: honorInsigniaCount, inline: true },
            { name: 'Total Honor', value: totalHonors, inline: true }
          )
          .setTimestamp();

        const icon = getHonorIconAttachment(honor);
        const files = [];
        if (icon) {
          // Discord accepts attachment:// URLs in embeds, but the builder URL validator rejects them.
          embed.data.thumbnail = { url: icon.thumbnail };
          files.push(icon.file);
        }

        try {
          if (!interaction.channel?.send) throw new Error('The command channel cannot accept messages.');
          await interaction.channel.send({
            content: `⚡ <@${target.id}>`,
            embeds: [embed],
            files,
            allowedMentions: { parse: [], users: [target.id] }
          });
        } catch (error) {
          console.error('Honor was saved, but its public announcement failed:', error);
          await interaction.editReply({
            content: `**${honorLabel(honor)}** was successfully saved for <@${target.id}>, but the public announcement could not be sent. Do not award it again; the award is already recorded.`,
            allowedMentions: { users: [target.id] }
          });
          return;
        }

        await interaction.editReply({
          content: `Successfully awarded **${honorLabel(honor)}** to <@${target.id}>. The public announcement has been posted.`,
          allowedMentions: { users: [target.id] }
        });
        return;
      }

      if (subcommand === 'remove') {
        const target = interaction.options.getUser('member', true);
        const honorKey = interaction.options.getString('honor', true);
        const honor = await getHonorByKey(honorKey);
        if (!honor || Number(honor.display_order) < 1 || Number(honor.display_order) > 8) {
          await interaction.reply({ content: 'That Honor is not currently available.', flags: MessageFlags.Ephemeral });
          return;
        }

        const result = await revokeHonor({
          honorKey,
          userId: target.id,
          actorUserId: interaction.user.id
        });
        await interaction.reply({
          content: result.status === 'revoked'
            ? `One active copy of **${honorLabel(honor)}** for <@${target.id}> has been revoked. Other copies and the award history are preserved.`
            : `<@${target.id}> does not have an active **${honorLabel(honor)}** award.`,
          flags: MessageFlags.Ephemeral,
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
        }).join('\\n');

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
            }).join('\\n')
          : 'No Honor history found.';

        await interaction.reply({
          content: `**Honor History — <@${target.id}>**\\n${content}`,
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
      if (interaction.deferred) {
        await interaction.editReply({
          content: 'The Honor command could not be completed. If the award was saved, check the member’s Ordu History before attempting it again.'
        }).catch(() => {});
      } else if (!interaction.replied) {
        await interaction.reply({
          content: 'The Honor command could not be completed.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerHonorCommands, honorLabel, getHonorIconAttachment, handleHonorAutocomplete };
