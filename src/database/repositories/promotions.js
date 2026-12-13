'use strict';

const { execute, withTransaction } = require('../client');

async function promoteMember({ userId, newRankKey, actorUserId, reason = null }) {
  if (!userId || !newRankKey || !actorUserId) {
    throw new TypeError('Member, new rank and promoting officer are required.');
  }

  return withTransaction(async tx => {
    const memberResult = await tx.execute({
      sql: 'SELECT main_rank_key FROM members WHERE user_id = ? AND membership_status = ?',
      args: [userId, 'active']
    });
    const member = memberResult.rows[0];
    if (!member) return { status: 'member_not_found' };

    const previousRankKey = String(member.main_rank_key);
    if (previousRankKey === newRankKey) return { status: 'unchanged' };

    await tx.execute({
      sql: `
        UPDATE members
        SET main_rank_key = ?, updated_at = CURRENT_TIMESTAMP
        WHERE user_id = ?
      `,
      args: [newRankKey, userId]
    });

    await tx.execute({
      sql: `
        INSERT INTO promotion_history
          (user_id, previous_rank_key, new_rank_key, actor_user_id, reason)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [userId, previousRankKey, newRankKey, actorUserId, reason]
    });

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, target_user_id, details_json)
        VALUES ('member_promoted', ?, ?, ?)
      `,
      args: [
        actorUserId,
        userId,
        JSON.stringify({ previousRankKey, newRankKey, reason })
      ]
    });

    return { status: 'promoted', previousRankKey, newRankKey };
  });
}

async function getPromotionHistory(userId) {
  const result = await execute({
    sql: `
      SELECT previous_rank_key, new_rank_key, actor_user_id, reason, created_at
      FROM promotion_history WHERE user_id = ?
      ORDER BY created_at DESC, id DESC
    `,
    args: [userId]
  });
  return result.rows;
}

module.exports = { promoteMember, getPromotionHistory };
