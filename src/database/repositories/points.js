'use strict';

const { randomUUID } = require('node:crypto');
const { execute, withTransaction } = require('../client');

async function getMemberAarPoints(userId) {
  const result = await execute({
    sql: `SELECT COALESCE(SUM(points), 0) AS total
          FROM aar_point_ledger WHERE user_id = ?`,
    args: [userId]
  });
  return Number(result.rows[0]?.total || 0);
}

async function addPointLedgerEntry(tx, entry) {
  const result = await tx.execute({
    sql: `
      INSERT INTO aar_point_ledger
        (user_id, source_type, source_id, points, reason, actor_user_id)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, source_type, source_id) DO NOTHING
    `,
    args: [
      entry.userId,
      entry.sourceType,
      String(entry.sourceId),
      entry.points,
      entry.reason || null,
      entry.actorUserId || null
    ]
  });
  return Number(result.rowsAffected || 0) === 1;
}

async function adjustAarPoints({ userId, points, reason, actorUserId }) {
  if (!userId || !Number.isFinite(points) || points === 0 || !reason?.trim()) {
    throw new TypeError('A target member, non-zero finite points amount and reason are required.');
  }

  const adjustmentId = randomUUID();
  await withTransaction(async tx => {
    await addPointLedgerEntry(tx, {
      userId,
      sourceType: 'manual_adjustment',
      sourceId: adjustmentId,
      points,
      reason: reason.trim(),
      actorUserId
    });

    await tx.execute({
      sql: `
        INSERT INTO audit_log
          (event_type, actor_user_id, target_user_id, details_json)
        VALUES ('aar_points_adjustment', ?, ?, ?)
      `,
      args: [
        actorUserId || null,
        userId,
        JSON.stringify({ adjustmentId, points, reason: reason.trim() })
      ]
    });
  });

  return { adjustmentId, total: await getMemberAarPoints(userId) };
}

async function getLeaderboard(limit = 10) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Leaderboard limit must be between 1 and 100.');
  }

  const result = await execute({
    sql: `
      SELECT m.user_id, m.main_rank_key,
             COALESCE(SUM(l.points), 0) AS total_points
      FROM members m
      INNER JOIN aar_point_ledger l ON l.user_id = m.user_id
      WHERE m.membership_status = 'active'
      GROUP BY m.user_id, m.main_rank_key
      HAVING COALESCE(SUM(l.points), 0) > 0
      ORDER BY total_points DESC, m.user_id ASC
      LIMIT ?
    `,
    args: [limit]
  });

  return result.rows.map((row, index) => ({
    position: index + 1,
    userId: String(row.user_id),
    mainRankKey: String(row.main_rank_key),
    points: Number(row.total_points)
  }));
}

module.exports = {
  getMemberAarPoints,
  addPointLedgerEntry,
  adjustAarPoints,
  getLeaderboard
};
