'use strict';

const { execute, withTransaction } = require('../client');

async function ensureMember(userId, guildId, joinedAt = null, initialProgression = null) {
  if (!userId || !guildId) throw new TypeError('userId and guildId are required.');

  return withTransaction(async tx => {
    const existing = await tx.execute({
      sql: 'SELECT joined_at FROM members WHERE user_id = ?',
      args: [userId]
    });
    const previousJoinedAt = existing.rows[0]?.joined_at;
    let rejoined = false;

    if (previousJoinedAt && joinedAt) {
      const previousTime = new Date(previousJoinedAt).getTime();
      const currentTime = new Date(joinedAt).getTime();
      if (
        Number.isFinite(previousTime) &&
        Number.isFinite(currentTime) &&
        previousTime !== currentTime
      ) {
        // Deletion and fresh Neophyte creation are atomic. If either fails,
        // the previous member record and all its personal data are restored.
        await deleteMemberDataInTransaction(tx, userId);
        rejoined = true;
      }
    }

    const progression = rejoined ? null : initialProgression;
    const mainRankKey = progression?.mainRankKey || 'unassigned';
    const officerRankKey = progression?.officerRankKey || null;
    const auxiliaryDepartmentKey = progression?.auxiliaryDepartmentKey || null;
    const auxiliaryRankKey = progression?.auxiliaryRankKey || null;

    await tx.execute({
      sql: `
        INSERT INTO members (
          user_id, guild_id, joined_at, main_rank_key, officer_rank_key,
          auxiliary_department_key, auxiliary_rank_key, membership_status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active')
        ON CONFLICT(user_id) DO UPDATE SET
          guild_id = excluded.guild_id,
          joined_at = COALESCE(members.joined_at, excluded.joined_at),
          main_rank_key = CASE WHEN ? = 1 THEN excluded.main_rank_key ELSE members.main_rank_key END,
          officer_rank_key = CASE WHEN ? = 1 THEN excluded.officer_rank_key ELSE members.officer_rank_key END,
          auxiliary_department_key = CASE WHEN ? = 1 THEN excluded.auxiliary_department_key ELSE members.auxiliary_department_key END,
          auxiliary_rank_key = CASE WHEN ? = 1 THEN excluded.auxiliary_rank_key ELSE members.auxiliary_rank_key END,
          membership_status = 'active',
          updated_at = CURRENT_TIMESTAMP
      `,
      args: [
        userId,
        guildId,
        joinedAt,
        mainRankKey,
        officerRankKey,
        auxiliaryDepartmentKey,
        auxiliaryRankKey,
        initialProgression ? 1 : 0,
        initialProgression ? 1 : 0,
        initialProgression ? 1 : 0,
        initialProgression ? 1 : 0
      ]
    });

    return {
      created: existing.rows.length === 0 || rejoined,
      rejoined,
      progressionInitialized: existing.rows.length === 0 || rejoined
    };
  });
}

async function getMemberIdsByRank(guildId, rankKey) {
  const result = await execute({
    sql: `
      SELECT user_id FROM members
      WHERE guild_id = ? AND membership_status = 'active' AND main_rank_key = ?
    `,
    args: [guildId, rankKey]
  });
  return result.rows.map(row => String(row.user_id));
}

async function getActiveMemberIds(guildId) {
  const result = await execute({
    sql: `SELECT user_id FROM members
          WHERE guild_id = ? AND membership_status = 'active'`,
    args: [guildId]
  });
  return result.rows.map(row => String(row.user_id));
}

function removeUserFromJson(value, userId) {
  if (Array.isArray(value)) {
    return value
      .filter(item => item !== userId)
      .map(item => removeUserFromJson(item, userId));
  }
  if (value && typeof value === 'object') {
    const cleaned = {};
    for (const [key, item] of Object.entries(value)) {
      if (item === userId) continue;
      cleaned[key] = removeUserFromJson(item, userId);
    }
    return cleaned;
  }
  return value;
}

async function scrubJsonColumn(tx, table, column, userId) {
  const result = await tx.execute(`SELECT id, ${column} AS payload FROM ${table}`);
  for (const row of result.rows) {
    if (typeof row.payload !== 'string') continue;
    let parsed;
    try {
      parsed = JSON.parse(row.payload);
    } catch {
      continue;
    }
    const cleaned = removeUserFromJson(parsed, userId);
    if (JSON.stringify(cleaned) === JSON.stringify(parsed)) continue;
    await tx.execute({
      sql: `UPDATE ${table} SET ${column} = ? WHERE id = ?`,
      args: [JSON.stringify(cleaned), row.id]
    });
  }
}

/**
 * Removes all member-owned Chapter records in one transaction.
 * Child tables with member foreign keys cascade automatically. Participant
 * references embedded in shared submission JSON are scrubbed before deletion.
 */
async function deleteMemberDataInTransaction(tx, userId) {
  if (!userId) throw new TypeError('userId is required.');

  await scrubJsonColumn(tx, 'aar_reports', 'details_json', userId);
  await scrubJsonColumn(tx, 'hunt_submissions', 'completers_json', userId);
  await scrubJsonColumn(tx, 'hunt_submissions', 'participants_json', userId);
  await scrubJsonColumn(tx, 'hunt_submissions', 'details_json', userId);
  await scrubJsonColumn(tx, 'trial_submissions', 'completers_json', userId);
  await scrubJsonColumn(tx, 'trial_submissions', 'participants_json', userId);
  await scrubJsonColumn(tx, 'trial_submissions', 'details_json', userId);
  await scrubJsonColumn(tx, 'audit_log', 'details_json', userId);

  // Retain shared Chapter records while removing the departed member's
  // personal actor/reviewer references from records owned by other members.
  for (const table of ['aar_reports', 'hunt_submissions', 'trial_submissions']) {
    await tx.execute({
      sql: `UPDATE ${table} SET reviewer_id = 'former_member' WHERE reviewer_id = ?`,
      args: [userId]
    });
  }
  await tx.execute({
    sql: "UPDATE promotion_history SET actor_user_id = 'former_member' WHERE actor_user_id = ?",
    args: [userId]
  });

  await tx.execute({
    sql: "UPDATE promotion_decrees SET actor_user_id = 'former_member' WHERE actor_user_id = ?",
    args: [userId]
  });
  await tx.execute({
    sql: "UPDATE aar_point_ledger SET actor_user_id = 'former_member' WHERE actor_user_id = ?",
    args: [userId]
  });
  await tx.execute({
    sql: "UPDATE double_aar_events SET started_by = 'former_member' WHERE started_by = ?",
    args: [userId]
  });
  await tx.execute({
    sql: "UPDATE double_aar_events SET ended_by = 'former_member' WHERE ended_by = ?",
    args: [userId]
  });
  await tx.execute({
    sql: "UPDATE neophyte_graduations SET approving_officer_id = 'former_member' WHERE approving_officer_id = ?",
    args: [userId]
  });
  await tx.execute({
    sql: "UPDATE honor_awards SET awarded_by = 'former_member' WHERE awarded_by = ?",
    args: [userId]
  });
  await tx.execute({
    sql: "UPDATE honor_awards SET revoked_by = 'former_member' WHERE revoked_by = ?",
    args: [userId]
  });

  // Preserve protected audit-cleanup receipts while anonymizing the actor.
  await tx.execute({
    sql: `UPDATE audit_log
          SET actor_user_id = 'former_member'
          WHERE event_type = 'audit_cleanup' AND actor_user_id = ?`,
    args: [userId]
  });

  // Other member-linked audit history is removed with the departing member.
  await tx.execute({
    sql: `DELETE FROM audit_log
          WHERE (actor_user_id = ? OR target_user_id = ?)
            AND event_type <> 'audit_cleanup'`,
    args: [userId, userId]
  });

  const result = await tx.execute({
    sql: 'DELETE FROM members WHERE user_id = ?',
    args: [userId]
  });

  return Number(result.rowsAffected || 0) > 0;
}

async function deleteMemberData(userId) {
  if (!userId) throw new TypeError('userId is required.');
  return withTransaction(tx => deleteMemberDataInTransaction(tx, userId));
}

async function reconcileGuildMembers(guildId, discordMemberIds) {
  if (!guildId || !Array.isArray(discordMemberIds)) {
    throw new TypeError('A guild ID and complete Discord member ID list are required.');
  }

  const liveIds = new Set(discordMemberIds);
  const storedIds = await getActiveMemberIds(guildId);
  const departedIds = storedIds.filter(id => !liveIds.has(id));

  for (const userId of departedIds) {
    await deleteMemberData(userId);
  }

  return { checked: storedIds.length, departed: departedIds.length };
}

module.exports = {
  ensureMember,
  getMemberIdsByRank,
  getActiveMemberIds,
  deleteMemberData,
  reconcileGuildMembers
};
