'use strict';

const { execute, withTransaction } = require('../client');

async function queueRoleAction({ userId, roleId, actionType, reason }) {
  if (!userId || !roleId || !['add', 'remove'].includes(actionType) || !reason) {
    throw new TypeError('A member, role, valid action type and reason are required.');
  }
  await execute({
    sql: `
      INSERT INTO role_reconciliation_actions
        (user_id, role_id, action_type, reason, status)
      VALUES (?, ?, ?, ?, 'pending')
      ON CONFLICT(user_id, role_id, action_type, reason) DO UPDATE SET
        status = 'pending', last_error = NULL,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [userId, roleId, actionType, reason]
  });
}

async function getPendingRoleActions(userId = null) {
  const result = await execute({
    sql: `
      SELECT id, user_id, role_id, action_type, reason, attempts
      FROM role_reconciliation_actions
      WHERE status IN ('pending', 'failed')
        AND (? IS NULL OR user_id = ?)
      ORDER BY created_at ASC, id ASC
    `,
    args: [userId, userId]
  });
  return result.rows;
}

async function updateRoleAction({ id, status, error = null }) {
  if (!['completed', 'failed'].includes(status)) {
    throw new TypeError('Invalid role action status.');
  }
  await execute({
    sql: `
      UPDATE role_reconciliation_actions
      SET status = ?, attempts = attempts + 1,
          last_error = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `,
    args: [status, error, id]
  });
}

async function getPendingGraduationDecrees() {
  const result = await execute({
    sql: `
      SELECT user_id, third_trial_submission_id, approving_officer_id,
             approving_officer_rank, decree_status
      FROM neophyte_graduations
      WHERE decree_status IN ('pending_template', 'pending_publish', 'failed')
      ORDER BY graduated_at ASC
    `
  });
  return result.rows;
}

async function updateGraduationDecree({ userId, status, messageId = null, error = null }) {
  if (!['pending_template', 'pending_publish', 'published', 'failed'].includes(status)) {
    throw new TypeError('Invalid graduation decree status.');
  }
  await execute({
    sql: `
      UPDATE neophyte_graduations
      SET decree_status = ?, decree_message_id = COALESCE(?, decree_message_id),
          last_error = ?
      WHERE user_id = ?
    `,
    args: [status, messageId, error, userId]
  });
}

async function updateGraduationDecrees({ userIds, status, messageId = null, error = null }) {
  if (!Array.isArray(userIds) || userIds.length === 0) {
    throw new TypeError('At least one graduate is required.');
  }
  if (!['pending_template', 'pending_publish', 'published', 'failed'].includes(status)) {
    throw new TypeError('Invalid graduation decree status.');
  }

  await withTransaction(async tx => {
    for (const userId of [...new Set(userIds.map(String))]) {
      await tx.execute({
        sql: `
          UPDATE neophyte_graduations
          SET decree_status = ?,
              decree_message_id = COALESCE(?, decree_message_id),
              last_error = ?
          WHERE user_id = ?
        `,
        args: [status, messageId, error, userId]
      });
    }
  });
}

module.exports = {
  queueRoleAction,
  getPendingRoleActions,
  updateRoleAction,
  getPendingGraduationDecrees,
  updateGraduationDecree,
  updateGraduationDecrees
};
