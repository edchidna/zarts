'use strict';

const { execute, withTransaction } = require('../client');
const { AUTOMATIC_PROMOTION_RULES, getRank } = require('../../features/ranks/ranks');

async function evaluateAutomaticPromotion({ userId, approvedReport }) {
  return withTransaction(async tx => {
    const memberResult = await tx.execute({
      sql: 'SELECT main_rank_key FROM members WHERE user_id = ? AND membership_status = ?',
      args: [userId, 'active']
    });
    const member = memberResult.rows[0];
    if (!member) return { status: 'member_not_found' };

    const currentMainRankKey = Object.hasOwn(approvedReport, 'currentMainRankKey')
      ? approvedReport.currentMainRankKey
      : member.main_rank_key;
    const nextRankKey = currentMainRankKey === 'battle_brother'
      ? 'proven_warrior'
      : null;
    const rule = nextRankKey ? AUTOMATIC_PROMOTION_RULES[nextRankKey] : null;
    if (!rule || !rule.qualifyingReport(approvedReport)) {
      return { status: 'no_automatic_promotion' };
    }

    const totalResult = await tx.execute({
      sql: 'SELECT COALESCE(SUM(points), 0) AS total FROM aar_point_ledger WHERE user_id = ?',
      args: [userId]
    });
    const totalPoints = Number(totalResult.rows[0]?.total || 0);
    if (totalPoints < rule.requiredPoints) {
      return { status: 'insufficient_points', totalPoints, requiredPoints: rule.requiredPoints };
    }

    const previousRank = getRank(currentMainRankKey);
    const nextRank = getRank(nextRankKey);
    const roleId = approvedReport.rankRoleIds?.[nextRank.roleConfigKey] || null;
    // Proven Warrior is a Veteran Trial eligibility gate, not a replacement for Battle-Brother.
    const previousRoleId = nextRankKey === 'proven_warrior'
      ? null
      : previousRank
        ? approvedReport.rankRoleIds?.[previousRank.roleConfigKey] || null
        : null;
    if (!roleId) {
      return {
        status: 'role_not_configured',
        rankKey: nextRankKey,
        requiredRoleEnvironmentVariable: `${nextRank.roleConfigKey.replace(/[A-Z]/g, letter => `_${letter}`).toUpperCase()}_ROLE_ID`
      };
    }

    await tx.execute({
      sql: `
        UPDATE members SET main_rank_key = ?, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ?
      `,
      args: [nextRankKey, userId]
    });

    await tx.execute({
      sql: `
        INSERT INTO promotion_history
          (user_id, previous_rank_key, new_rank_key, actor_user_id, reason)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [
        userId,
        currentMainRankKey,
        nextRankKey,
        approvedReport.reviewerId,
        'Automatic rank progression after approved AAR'
      ]
    });

    if (roleId) {
      await tx.execute({
        sql: `
          INSERT INTO rank_role_grants
            (user_id, rank_key, role_id, previous_role_id, additional_role_id)
          VALUES (?, ?, ?, ?, NULL)
          ON CONFLICT(user_id, rank_key) DO UPDATE SET
            role_id = excluded.role_id,
            previous_role_id = excluded.previous_role_id,
            remove_role_id = NULL,
            grant_status = 'pending',
            last_error = NULL,
            updated_at = CURRENT_TIMESTAMP
        `,
        args: [userId, nextRankKey, roleId, previousRoleId]
      });
    }

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, target_user_id, details_json)
        VALUES ('automatic_promotion', ?, ?, ?)
      `,
      args: [
        approvedReport.reviewerId,
        userId,
        JSON.stringify({
          previousRankKey: currentMainRankKey,
          newRankKey: nextRankKey,
          totalPoints,
          reportId: approvedReport.reportId
        })
      ]
    });

    return {
      status: 'promoted',
      previousRankKey: currentMainRankKey,
      newRankKey: nextRankKey,
      roleId
    };
  });
}

async function getPendingRankRoleGrants(userId = null) {
  const result = await execute({
    sql: `
      SELECT id, user_id, rank_key, role_id, previous_role_id, additional_role_id, remove_role_id, attempts
      FROM rank_role_grants
      WHERE grant_status IN ('pending', 'failed')
        AND (? IS NULL OR user_id = ?)
      ORDER BY created_at ASC, id ASC
    `,
    args: [userId, userId]
  });
  return result.rows;
}

async function updateRankRoleGrant({ id, status, error = null }) {
  if (!['granted', 'failed'].includes(status)) {
    throw new TypeError('Invalid rank role grant status.');
  }
  await execute({
    sql: `
      UPDATE rank_role_grants
      SET grant_status = ?, attempts = attempts + 1,
          last_error = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [status, error, id]
  });
}

module.exports = {
  evaluateAutomaticPromotion,
  getPendingRankRoleGrants,
  updateRankRoleGrant
};
