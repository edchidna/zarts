'use strict';

const { execute, withTransaction } = require('../client');

const RANK_COLUMNS = Object.freeze({
  main: 'main_rank_key',
  officer: 'officer_rank_key',
  auxiliary: 'auxiliary_rank_key'
});

async function promoteMember({
  userId,
  newRankKey,
  currentRankKey = null,
  currentDepartmentKey = undefined,
  actorUserId,
  reason = null,
  category = 'main',
  roleId = null,
  previousRoleId = null,
  additionalRoleId = null,
  removeRoleId = null,
  departmentKey = null,
  affiliationKey = null,
  affiliationName = null,
  actorRankName = null,
  rankName = null
}) {
  if (!userId || !newRankKey || !actorUserId) {
    throw new TypeError('Member, new rank and promoting officer are required.');
  }
  const rankColumn = RANK_COLUMNS[category];
  if (!rankColumn) throw new TypeError('Invalid promotion category.');
  if (category === 'auxiliary' && !departmentKey) {
    throw new TypeError('An auxiliary department is required for auxiliary rank promotion.');
  }

  return withTransaction(async tx => {
    const memberResult = await tx.execute({
      sql: `SELECT ${rankColumn} AS current_rank, auxiliary_department_key
            FROM members WHERE user_id = ? AND membership_status = 'active'`,
      args: [userId]
    });
    const member = memberResult.rows[0];
    if (!member) return { status: 'member_not_found' };

    const previousRankKey = currentRankKey !== null
      ? String(currentRankKey)
      : (member.current_rank ? String(member.current_rank) : 'none');
    const previousDepartmentKey = currentDepartmentKey === undefined
      ? member.auxiliary_department_key
      : currentDepartmentKey;
    if (
      category === 'auxiliary' &&
      previousDepartmentKey &&
      previousDepartmentKey !== departmentKey
    ) {
      return { status: 'different_auxiliary_department' };
    }
    if (previousRankKey === newRankKey) return { status: 'unchanged' };

    if (category === 'auxiliary') {
      await tx.execute({
        sql: `
          UPDATE members
          SET auxiliary_department_key = ?, auxiliary_rank_key = ?,
              updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ?
        `,
        args: [departmentKey, newRankKey, userId]
      });
    } else {
      await tx.execute({
        sql: `
          UPDATE members
          SET ${rankColumn} = ?, updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ?
        `,
        args: [newRankKey, userId]
      });
    }

    const categoryPrefix = category === 'auxiliary'
      ? `auxiliary:${departmentKey}`
      : category;
    const storedPrevious = category === 'main'
      ? previousRankKey
      : `${categoryPrefix}:${previousRankKey}`;
    const storedNew = category === 'main'
      ? newRankKey
      : `${categoryPrefix}:${newRankKey}`;

    const promotionInsert = await tx.execute({
      sql: `
        INSERT INTO promotion_history
          (user_id, previous_rank_key, new_rank_key, actor_user_id, reason)
        VALUES (?, ?, ?, ?, ?)
      `,
      args: [userId, storedPrevious, storedNew, actorUserId, reason]
    });
    const promotionId = Number(promotionInsert.lastInsertRowid);
    let decreeId = null;

    if (additionalRoleId && affiliationKey && affiliationName && actorRankName && rankName) {
      const decreeInsert = await tx.execute({
        sql: `
          INSERT INTO promotion_decrees
            (promotion_id, user_id, rank_key, rank_name, affiliation_key,
             affiliation_name, actor_user_id, actor_rank_name, status)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_template')
        `,
        args: [
          promotionId,
          userId,
          storedNew,
          rankName || newRankKey.replaceAll('_', ' '),
          affiliationKey,
          affiliationName,
          actorUserId,
          actorRankName
        ]
      });
      decreeId = Number(decreeInsert.lastInsertRowid);
    }

    if (roleId) {
      await tx.execute({
        sql: `
          INSERT INTO rank_role_grants
            (user_id, rank_key, role_id, previous_role_id, additional_role_id, remove_role_id)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, rank_key) DO UPDATE SET
            role_id = excluded.role_id,
            previous_role_id = excluded.previous_role_id,
            additional_role_id = excluded.additional_role_id,
            remove_role_id = excluded.remove_role_id,
            grant_status = 'pending',
            last_error = NULL,
            updated_at = CURRENT_TIMESTAMP
        `,
        args: [userId, storedNew, roleId, previousRoleId, additionalRoleId, removeRoleId]
      });
    }

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, target_user_id, details_json)
        VALUES ('member_promoted', ?, ?, ?)
      `,
      args: [
        actorUserId,
        userId,
        JSON.stringify({
          category,
          previousRankKey,
          newRankKey,
          reason,
          roleId,
          additionalRoleId,
          removeRoleId,
          affiliationKey,
          affiliationName,
          actorRankName
        })
      ]
    });

    return {
      status: 'promoted',
      category,
      departmentKey,
      previousRankKey,
      newRankKey,
      roleId,
      previousRoleId: previousRoleId || null,
      additionalRoleId: additionalRoleId || null,
      removeRoleId: removeRoleId || null,
      affiliationKey: affiliationKey || null,
      affiliationName: affiliationName || null,
      rankName: rankName || newRankKey.replaceAll('_', ' '),
      promotionId,
      decreeId
    };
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


async function getPromotionDecree(decreeId) {
  const result = await execute({
    sql: 'SELECT * FROM promotion_decrees WHERE id = ? LIMIT 1',
    args: [Number(decreeId)]
  });
  return result.rows[0] || null;
}

async function getPendingPromotionDecrees() {
  const result = await execute({
    sql: `
      SELECT id FROM promotion_decrees
      WHERE status IN ('pending_template', 'pending_publish', 'failed')
      ORDER BY created_at ASC, id ASC
    `
  });
  return result.rows;
}

async function updatePromotionDecree({ id, status, messageId = null, error = null }) {
  if (!['pending_template', 'pending_publish', 'published', 'failed'].includes(status)) {
    throw new TypeError('Invalid promotion decree status.');
  }
  await execute({
    sql: `
      UPDATE promotion_decrees
      SET status = ?,
          message_id = COALESCE(?, message_id),
          last_error = ?,
          published_at = CASE WHEN ? = 'published' THEN CURRENT_TIMESTAMP ELSE published_at END
      WHERE id = ?
    `,
    args: [status, messageId, error, status, Number(id)]
  });
}

module.exports = {
  promoteMember,
  getPromotionHistory,
  getPromotionDecree,
  getPendingPromotionDecrees,
  updatePromotionDecree
};
