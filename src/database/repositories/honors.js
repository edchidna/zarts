'use strict';

const { execute, withTransaction } = require('../client');

async function getHonorByKey(honorKey) {
  const result = await execute({
    sql: 'SELECT * FROM honors WHERE honor_key = ? LIMIT 1',
    args: [honorKey]
  });
  return result.rows[0] || null;
}

async function getActiveHonorAwards() {
  const result = await execute({
    sql: `
      SELECT a.id AS award_id, a.user_id, a.honor_key,
             h.display_name, h.title, h.description, h.icon_url,
             a.awarded_by, a.awarded_at
      FROM honor_awards a
      INNER JOIN honors h ON h.honor_key = a.honor_key
      WHERE a.active = 1
      ORDER BY h.display_order ASC, a.awarded_at DESC, a.id DESC
    `
  });
  return result.rows;
}

async function listHonors() {
  const result = await execute({
    sql: `
      SELECT h.honor_key, h.display_name, h.title, h.description,
             h.icon_url, h.display_order, COUNT(a.id) AS active_awards
      FROM honors h
      LEFT JOIN honor_awards a
        ON a.honor_key = h.honor_key AND a.active = 1
      GROUP BY h.honor_key, h.display_name, h.title, h.description,
               h.icon_url, h.display_order
      ORDER BY h.display_order ASC
    `
  });
  return result.rows;
}

async function giveHonor({ honorKey, userId, actorUserId }) {
  if (!honorKey || !userId || !actorUserId) {
    throw new TypeError('Honor, recipient and awarding officer are required.');
  }

  try {
    return await withTransaction(async tx => {
      const existing = await tx.execute({
        sql: `
          SELECT id FROM honor_awards
          WHERE honor_key = ? AND user_id = ? AND active = 1
          ORDER BY awarded_at DESC, id DESC
          LIMIT 1
        `,
        args: [honorKey, userId]
      });
      if (existing.rows.length > 0) {
        return {
          status: 'already_active',
          awardId: Number(existing.rows[0].id)
        };
      }

      const result = await tx.execute({
        sql: `
          INSERT INTO honor_awards (honor_key, user_id, awarded_by)
          VALUES (?, ?, ?)
        `,
        args: [honorKey, userId, actorUserId]
      });
      const awardId = Number(result.lastInsertRowid);

      await tx.execute({
        sql: `
          INSERT INTO audit_log (event_type, actor_user_id, target_user_id, details_json)
          VALUES ('honor_awarded', ?, ?, ?)
        `,
        args: [actorUserId, userId, JSON.stringify({ honorKey, awardId })]
      });

      return { status: 'awarded', awardId };
    });
  } catch (error) {
    // The partial unique index closes the race between concurrent awards.
    if (!String(error.message).includes('honor_awards.user_id, honor_awards.honor_key')) {
      throw error;
    }
    const existing = await execute({
      sql: `
        SELECT id FROM honor_awards
        WHERE honor_key = ? AND user_id = ? AND active = 1
        ORDER BY awarded_at DESC, id DESC
        LIMIT 1
      `,
      args: [honorKey, userId]
    });
    if (existing.rows.length === 0) throw error;
    return {
      status: 'already_active',
      awardId: Number(existing.rows[0].id)
    };
  }
}

async function revokeHonor({ awardId, honorKey, userId, actorUserId }) {
  if (!actorUserId || !userId) {
    throw new TypeError('Recipient and revoking officer are required.');
  }

  return withTransaction(async tx => {
    const result = awardId
      ? await tx.execute({
          sql: `
            UPDATE honor_awards
            SET active = 0, revoked_by = ?, revoked_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ? AND active = 1
          `,
          args: [actorUserId, awardId, userId]
        })
      : await tx.execute({
          sql: `
            UPDATE honor_awards
            SET active = 0, revoked_by = ?, revoked_at = CURRENT_TIMESTAMP
            WHERE id = (
              SELECT id FROM honor_awards
              WHERE honor_key = ? AND user_id = ? AND active = 1
              ORDER BY awarded_at DESC, id DESC LIMIT 1
            )
          `,
          args: [actorUserId, honorKey, userId]
        });

    if (Number(result.rowsAffected || 0) !== 1) return { status: 'not_active' };

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, target_user_id, details_json)
        VALUES ('honor_revoked', ?, ?, ?)
      `,
      args: [actorUserId, userId, JSON.stringify({ awardId: awardId || null, honorKey: honorKey || null })]
    });
    return { status: 'revoked' };
  });
}

async function getMemberHonorHistory(userId) {
  const result = await execute({
    sql: `
      SELECT a.id AS award_id, a.honor_key, h.display_name, h.title,
             h.description, h.icon_url, a.awarded_by, a.awarded_at,
             a.revoked_by, a.revoked_at, a.active
      FROM honor_awards a
      INNER JOIN honors h ON h.honor_key = a.honor_key
      WHERE a.user_id = ?
      ORDER BY a.awarded_at DESC, a.id DESC
    `,
    args: [userId]
  });
  return result.rows;
}

async function renameHonor(honorKey, displayName, actorUserId) {
  if (!displayName?.trim()) throw new TypeError('A non-empty Honor name is required.');
  const result = await execute({
    sql: 'UPDATE honors SET display_name = ? WHERE honor_key = ?',
    args: [displayName.trim(), honorKey]
  });
  if (Number(result.rowsAffected || 0) !== 1) return false;

  await execute({
    sql: `
      INSERT INTO audit_log (event_type, actor_user_id, details_json)
      VALUES ('honor_renamed', ?, ?)
    `,
    args: [actorUserId, JSON.stringify({ honorKey, displayName: displayName.trim() })]
  });
  return true;
}

async function setHonorLayout(mode, actorUserId) {
  if (!['fixed', 'sequential'].includes(mode)) {
    throw new TypeError('Honor layout must be fixed or sequential.');
  }
  await execute({
    sql: `
      INSERT INTO honor_settings (setting_key, setting_value)
      VALUES ('layout_mode', ?)
      ON CONFLICT(setting_key) DO UPDATE SET
        setting_value = excluded.setting_value,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [mode]
  });
  await execute({
    sql: `
      INSERT INTO audit_log (event_type, actor_user_id, details_json)
      VALUES ('honor_layout_changed', ?, ?)
    `,
    args: [actorUserId, JSON.stringify({ mode })]
  });
}


async function getMemberHonorDisplayLayout(userId) {
  if (!userId) throw new TypeError('A member ID is required for the Honor card layout.');

  const [setting, result] = await Promise.all([
    execute({
      sql: "SELECT setting_value FROM honor_settings WHERE setting_key = 'layout_mode'",
      args: []
    }),
    execute({
      sql: `
        SELECT h.honor_key, h.display_name, h.display_order, h.icon_url,
               COUNT(*) AS count, MIN(a.awarded_at) AS first_awarded_at
        FROM honor_awards a
        INNER JOIN honors h ON h.honor_key = a.honor_key
        WHERE a.user_id = ? AND a.active = 1
        GROUP BY h.honor_key, h.display_name, h.display_order, h.icon_url
        ORDER BY h.display_order ASC
      `,
      args: [userId]
    })
  ]);

  const layoutMode = setting.rows[0]?.setting_value === 'sequential'
    ? 'sequential'
    : 'fixed';
  const active = result.rows.map(row => ({
    ...row,
    count: Number(row.count || 1)
  }));
  const leftColumn = Array(5).fill(null);
  const rightColumn = Array(5).fill(null);

  if (layoutMode === 'fixed') {
    for (const item of active) {
      const order = Number(item.display_order);
      if (order >= 1 && order <= 5) leftColumn[order - 1] = item;
      else if (order >= 6 && order <= 10) rightColumn[order - 6] = item;
    }
  } else {
    active.sort((a, b) =>
      String(a.first_awarded_at).localeCompare(String(b.first_awarded_at))
    );
    active.forEach((item, index) => {
      if (index < 5) leftColumn[index] = item;
      else if (index < 10) rightColumn[index - 5] = item;
    });
  }

  return { layoutMode, leftColumn, rightColumn };
}

module.exports = {
  getHonorByKey,
  getActiveHonorAwards,
  listHonors,
  giveHonor,
  revokeHonor,
  getMemberHonorHistory,
  getMemberHonorDisplayLayout,
  renameHonor,
  setHonorLayout
};
