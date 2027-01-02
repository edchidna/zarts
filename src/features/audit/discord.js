'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, MessageFlags } = require('discord.js');
const { getAuditEntries, previewAuditCleanup, cleanupAuditLog } = require('../../database/repositories/audit');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

function formatAuditLog(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = String(row.event_type || 'other');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }

  const sections = [];
  for (const [eventType, entries] of groups) {
    sections.push(`=== ${eventType.toUpperCase()} (${entries.length}) ===`);
    for (const row of entries) {
      sections.push([
        `ID: ${row.id}`,
        `Time: ${row.created_at}`,
        `Actor: ${row.actor_tag || row.actor_user_id || 'System'}`,
        `Actor ID: ${row.actor_user_id || 'N/A'}`,
        `Command: ${row.command_name || 'N/A'}`,
        `Target: ${row.target_user_id || 'N/A'}`,
        `Denial: ${row.denial_reason || 'N/A'}`,
        `Details: ${row.details_json || '{}'}`,
        ''
      ].join('\n'));
    }
  }
  return ['ZARTS AUDIT LOG', `Generated: ${new Date().toISOString()}`, '', ...sections].join('\n');
}

function registerAuditCommands(client, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    if (interaction.isChatInputCommand() && interaction.commandName === 'auditlog') {
      try {
        if (!isCommandAllowed(interaction, permissionPolicy)) {
          await denyInteraction(interaction);
          return;
        }

        const subcommand = interaction.options.getSubcommand();
        if (subcommand === 'view') {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const rows = [];
          const pageSize = 10000;
          let offset = 0;
          while (true) {
            const page = await getAuditEntries({ limit: pageSize, offset });
            rows.push(...page);
            if (page.length < pageSize) break;
            offset += pageSize;
          }
          const content = formatAuditLog(rows);
          const file = new AttachmentBuilder(Buffer.from(content, 'utf8'), {
            name: `zarts-audit-log-${new Date().toISOString().slice(0, 10)}.txt`
          });
          await interaction.editReply({
            content: `Complete available audit history: ${rows.length} record(s).`,
            files: [file]
          });
          return;
        }

        if (subcommand === 'cleanup') {
          const count = await previewAuditCleanup(30);
          if (count === 0) {
            await interaction.reply({
              content: 'There are no audit records older than 30 days to clean up.',
              flags: MessageFlags.Ephemeral
            });
            return;
          }

          const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`zarts_audit_cleanup_confirm_${interaction.user.id}`)
              .setLabel(`Delete ${count} old record(s)`)
              .setStyle(ButtonStyle.Danger)
          );
          await interaction.reply({
            content: `Cleanup preview: **${count}** audit record(s) are older than 30 days. This action cannot be undone. Confirm to proceed.`,
            components: [row],
            flags: MessageFlags.Ephemeral
          });
        }
      } catch (error) {
        console.error('Audit command failed:', error);
        if (!interaction.replied && !interaction.deferred) {
          await interaction.reply({
            content: 'The audit command could not be completed.',
            flags: MessageFlags.Ephemeral
          }).catch(() => {});
        }
      }
      return;
    }

    if (interaction.isButton()) {
      const match = interaction.customId.match(/^zarts_audit_cleanup_confirm_(\d+)$/);
      if (!match) return;

      if (interaction.user.id !== match[1] || !isCommandAllowed({
        commandName: 'auditlog',
        guild: interaction.guild,
        member: interaction.member,
        user: interaction.user,
        options: { getSubcommand: () => 'cleanup' }
      }, permissionPolicy)) {
        await denyInteraction(interaction, 'audit_cleanup_permission_denied');
        return;
      }

      try {
        await interaction.deferUpdate();
        const result = await cleanupAuditLog({
          actorUserId: interaction.user.id,
          days: 30
        });
        await interaction.editReply({
          content: `Audit cleanup completed. Deleted ${result.deletedCount} record(s) older than 30 days. A protected cleanup record was retained.`,
          components: []
        });
      } catch (error) {
        console.error('Audit cleanup failed:', error);
        await interaction.followUp({
          content: 'Audit cleanup failed. No success was recorded; check the bot logs.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerAuditCommands, formatAuditLog };
