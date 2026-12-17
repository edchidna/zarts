'use strict';

const { execute, withTransaction } = require('../client');

async function recordAuditEvent({
  eventType,
  actorUserId = null,
  actorTag = null,
  commandName = null,
  targetUserId = null,
  details = {},
  denialReason = null
}) {
  await execute({
    sql: `
      INSERT INTO audit_log
        (event_type, actor_user_id, actor_tag, command_name,
         target_user_id, details_json, denial_reason)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      eventType,
      actorUserId,
      actorTag,
      commandName,
      targetUserId,
      JSON.stringify(details),
      denialReason
    ]
  });
}

async function recordPermissionDenial(interaction, reason = 'permission_denied') {
  let subcommand = null;
  try {
    subcommand = interaction.options?.getSubcommand(false) || null;
  } catch {
    // Component interactions and commands without subcommands use their root name.
  }
  const commandName = interaction.commandName
    ? [interaction.commandName, subcommand].filter(Boolean).join(' ')
    : (interaction.customId || 'unknown');

  await execute({
    sql: `
      INSERT INTO audit_log
        (event_type, actor_user_id, actor_tag, command_name, denial_reason, details_json)
      VALUES ('permission_denied', ?, ?, ?, ?, ?)
    `,
    args: [
      interaction.user?.id || null,
      interaction.user?.tag || interaction.user?.username || null,
      commandName,
      reason,
      JSON.stringify({
        guildId: interaction.guildId || null,
        channelId: interaction.channelId || null
      })
    ]
  });
}

async function getAuditEntries({ olderThanDays = null, limit = 10000, offset = 0 } = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000) {
    throw new RangeError('Audit result limit must be between 1 and 10000.');
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new RangeError('Audit result offset must be a non-negative whole number.');
  }

  const result = await execute({
    sql: `
      SELECT id, event_type, actor_user_id, actor_tag, command_name,
             target_user_id, details_json, denial_reason, created_at
      FROM audit_log
      WHERE (? IS NULL OR created_at < datetime('now', ?))
      ORDER BY created_at DESC, id DESC
      LIMIT ? OFFSET ?
    `,
    args: [
      olderThanDays === null ? null : 0,
      olderThanDays === null ? null : `-${Number(olderThanDays)} days`,
      limit,
      offset
    ]
  });
  return result.rows;
}

async function cleanupAuditLog({ actorUserId, days = 30 }) {
  if (!actorUserId) throw new TypeError('An authorized cleanup actor is required.');
  if (!Number.isInteger(days) || days < 1) {
    throw new RangeError('Cleanup age must be a positive whole number of days.');
  }

  return withTransaction(async tx => {
    const countResult = await tx.execute({
      sql: `SELECT COUNT(*) AS count FROM audit_log
            WHERE created_at < datetime('now', ?)
              AND event_type <> 'audit_cleanup'`,
      args: [`-${days} days`]
    });
    const deletedCount = Number(countResult.rows[0]?.count || 0);

    await tx.execute({
      sql: `DELETE FROM audit_log
        WHERE created_at < datetime('now', ?)
          AND event_type <> 'audit_cleanup'`,
      args: [`-${days} days`]
    });

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, details_json)
        VALUES ('audit_cleanup', ?, ?)
      `,
      args: [actorUserId, JSON.stringify({ days, deletedCount })]
    });

    return { deletedCount, days };
  });
}

async function previewAuditCleanup(days = 30) {
  if (!Number.isInteger(days) || days < 1) {
    throw new RangeError('Cleanup age must be a positive whole number of days.');
  }
  const result = await execute({
    sql: `SELECT COUNT(*) AS count FROM audit_log
          WHERE created_at < datetime('now', ?)
            AND event_type <> 'audit_cleanup'`,
    args: [`-${days} days`]
  });
  return Number(result.rows[0]?.count || 0);
}

module.exports = {
  recordPermissionDenial,
  recordAuditEvent,
  getAuditEntries,
  previewAuditCleanup,
  cleanupAuditLog
};
