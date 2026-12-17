'use strict';

const { execute, withTransaction } = require('../client');

async function getActiveDoubleAarEvent() {
  await execute({
    sql: `
      UPDATE double_aar_events
      SET status = 'expired', ended_at = COALESCE(ended_at, CURRENT_TIMESTAMP)
      WHERE status = 'active' AND expires_at <= CURRENT_TIMESTAMP
    `
  });

  const result = await execute({
    sql: `
      SELECT id, started_by, started_at, expires_at
      FROM double_aar_events
      WHERE status = 'active' AND expires_at > CURRENT_TIMESTAMP
      ORDER BY id DESC LIMIT 1
    `
  });
  return result.rows[0] || null;
}

async function startDoubleAarEvent({ actorUserId, durationHours }) {
  if (!actorUserId || !Number.isInteger(durationHours) || durationHours < 1 || durationHours > 8760) {
    throw new TypeError('An actor and a duration from 1 to 8760 whole hours are required.');
  }

  return withTransaction(async tx => {
    await tx.execute({
      sql: `
        UPDATE double_aar_events
        SET status = 'expired', ended_at = CURRENT_TIMESTAMP
        WHERE status = 'active' AND expires_at <= CURRENT_TIMESTAMP
      `
    });

    const active = await tx.execute({
      sql: `SELECT id FROM double_aar_events WHERE status = 'active' LIMIT 1`
    });
    if (active.rows.length > 0) return { status: 'already_active' };

    const inserted = await tx.execute({
      sql: `
        INSERT INTO double_aar_events (started_by, started_at, expires_at, status)
        VALUES (?, CURRENT_TIMESTAMP, datetime('now', ?), 'active')
      `,
      args: [actorUserId, `+${durationHours} hours`]
    });

    const row = await tx.execute({
      sql: 'SELECT id, started_at, expires_at FROM double_aar_events WHERE id = ?',
      args: [Number(inserted.lastInsertRowid)]
    });

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, details_json)
        VALUES ('double_aar_started', ?, ?)
      `,
      args: [
        actorUserId,
        JSON.stringify({ eventId: Number(inserted.lastInsertRowid), durationHours })
      ]
    });

    return { status: 'started', event: row.rows[0] };
  });
}

async function stopDoubleAarEvent(actorUserId) {
  if (!actorUserId) throw new TypeError('An actor is required.');

  return withTransaction(async tx => {
    await tx.execute({
      sql: `
        UPDATE double_aar_events
        SET status = 'expired', ended_at = COALESCE(ended_at, CURRENT_TIMESTAMP)
        WHERE status = 'active' AND expires_at <= CURRENT_TIMESTAMP
      `
    });

    const active = await tx.execute({
      sql: `SELECT id FROM double_aar_events WHERE status = 'active' LIMIT 1`
    });
    if (!active.rows[0]) return { status: 'not_active' };

    const eventId = Number(active.rows[0].id);
    await tx.execute({
      sql: `
        UPDATE double_aar_events
        SET status = 'ended', ended_at = CURRENT_TIMESTAMP, ended_by = ?
        WHERE id = ? AND status = 'active'
      `,
      args: [actorUserId, eventId]
    });

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, details_json)
        VALUES ('double_aar_stopped', ?, ?)
      `,
      args: [actorUserId, JSON.stringify({ eventId })]
    });

    return { status: 'stopped', eventId };
  });
}

async function captureDoubleAarEligibility() {
  const event = await getActiveDoubleAarEvent();
  return Boolean(event);
}

module.exports = {
  getActiveDoubleAarEvent,
  startDoubleAarEvent,
  stopDoubleAarEvent,
  captureDoubleAarEligibility
};
