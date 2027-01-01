'use strict';

const { randomUUID } = require('node:crypto');
const { execute, withTransaction } = require('../client');

const ISOLATED_USER_ID = '616643491635658786';

function isIsolatedUser(userId) {
  return String(userId) === ISOLATED_USER_ID;
}

function getAwardablePoints(userId, points) {
  const amount = Number(points);
  return isIsolatedUser(userId) && amount > 0 ? 0 : amount;
}

async function getMemberAarPoints(userId) {
  const result = await execute({
    sql: `SELECT COALESCE(SUM(points), 0) AS total
          FROM aar_point_ledger WHERE user_id = ?`,
    args: [userId]
  });
  return Number(result.rows[0]?.total || 0);
}

async function addPointLedgerEntry(tx, entry) {
  const awardedPoints = getAwardablePoints(entry.userId, entry.points);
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
      awardedPoints,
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
  const appliedPoints = getAwardablePoints(userId, points);
  await withTransaction(async tx => {
    await addPointLedgerEntry(tx, {
      userId,
      sourceType: 'manual_adjustment',
      sourceId: adjustmentId,
      points: appliedPoints,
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
        JSON.stringify({ adjustmentId, requestedPoints: points, appliedPoints, reason: reason.trim() })
      ]
    });
  });

  return { adjustmentId, appliedPoints, total: await getMemberAarPoints(userId) };
}

function formatSqliteUtcTimestamp(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

function getWeeklyLeaderboardPeriod(now = new Date()) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new TypeError('A valid date is required for the weekly leaderboard period.');
  }

  // The weekly reset is Wednesday at 12:00 WIB (05:00 UTC).
  const start = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    5, 0, 0, 0
  ));
  const daysSinceWednesday = (now.getUTCDay() - 3 + 7) % 7;
  start.setUTCDate(start.getUTCDate() - daysSinceWednesday);

  if (now.getTime() < start.getTime()) {
    start.setUTCDate(start.getUTCDate() - 7);
  }

  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);

  return {
    start: formatSqliteUtcTimestamp(start),
    end: formatSqliteUtcTimestamp(end)
  };
}

async function getWeeklyLeaderboard(limit = 10, now = new Date()) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new RangeError('Leaderboard limit must be between 1 and 100.');
  }

  const period = getWeeklyLeaderboardPeriod(now);
  const result = await execute({
    sql: `
      SELECT m.user_id, m.main_rank_key,
             COALESCE(SUM(l.points), 0) AS total_points
      FROM members m
      INNER JOIN aar_point_ledger l ON l.user_id = m.user_id
      WHERE m.membership_status = 'active'
        AND l.source_type = 'aar_report'
        AND l.created_at >= ?
        AND l.created_at < ?
      GROUP BY m.user_id, m.main_rank_key
      HAVING COALESCE(SUM(l.points), 0) > 0
      ORDER BY total_points DESC, m.user_id ASC
      LIMIT ?
    `,
    args: [period.start, period.end, limit]
  });

  return result.rows.map((row, index) => ({
    position: index + 1,
    userId: String(row.user_id),
    mainRankKey: String(row.main_rank_key),
    points: Number(row.total_points)
  }));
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
  ISOLATED_USER_ID,
  isIsolatedUser,
  getAwardablePoints,
  getMemberAarPoints,
  addPointLedgerEntry,
  adjustAarPoints,
  getLeaderboard,
  getWeeklyLeaderboard,
  getWeeklyLeaderboardPeriod
};
