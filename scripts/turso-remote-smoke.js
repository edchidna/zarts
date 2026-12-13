'use strict';

require('dotenv').config();

const {
  initializeDatabase,
  execute,
  withTransaction,
  closeDatabase
} = require('../src/database/client');
const { runMigrations } = require('../src/database/migrations');
const { ensureMember, deleteMemberData } = require('../src/database/repositories/members');
const { addPointLedgerEntry, getMemberAarPoints } = require('../src/database/repositories/points');

function requireRemoteTestConfig() {
  const url = process.env.ZARTS_TEST_TURSO_DATABASE_URL?.trim();
  const authToken = process.env.ZARTS_TEST_TURSO_AUTH_TOKEN?.trim();

  if (!url || !authToken) {
    throw new Error(
      'Set ZARTS_TEST_TURSO_DATABASE_URL and ZARTS_TEST_TURSO_AUTH_TOKEN for a dedicated disposable Turso database.'
    );
  }
  if (!url.startsWith('libsql://')) {
    throw new Error('The remote smoke test accepts only a libsql:// Turso URL.');
  }
  if (process.env.ZARTS_TEST_DATABASE_CONFIRMATION !== 'DISPOSABLE') {
    throw new Error('Set ZARTS_TEST_DATABASE_CONFIRMATION=DISPOSABLE only after verifying this database contains no production data.');
  }
  if (
    process.env.TURSO_DATABASE_URL &&
    url === process.env.TURSO_DATABASE_URL.trim()
  ) {
    throw new Error('Refusing to run the remote smoke test against TURSO_DATABASE_URL.');
  }

  return { url, authToken };
}

async function main() {
  const config = requireRemoteTestConfig();
  const userId = `zarts-remote-smoke-${Date.now()}`;
  const rollbackUserId = `${userId}-rollback`;
  let memberCreated = false;

  try {
    await initializeDatabase(config);

    // Never apply migrations or write smoke-test data to an existing database.
    // This test is intentionally restricted to a freshly created disposable DB.
    const existingTables = await execute(`
      SELECT name FROM sqlite_master
      WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
      ORDER BY name
    `);
    if (existingTables.rows.length > 0) {
      throw new Error(
        'Remote smoke test requires a completely empty disposable database. ' +
        'Existing tables were found; no migrations or test writes were attempted.'
      );
    }

    await runMigrations();

    const foreignKeys = await execute('PRAGMA foreign_keys');
    if (Number(foreignKeys.rows[0]?.foreign_keys) !== 1) {
      throw new Error('Remote Turso foreign-key enforcement is not enabled.');
    }

    try {
      await withTransaction(async tx => {
        await tx.execute({
          sql: `
            INSERT INTO members (user_id, guild_id, main_rank_key)
            VALUES (?, 'zarts-remote-smoke', 'neophyte')
          `,
          args: [rollbackUserId]
        });
        throw new Error('intentional-remote-rollback-check');
      });
      throw new Error('Remote transaction unexpectedly committed.');
    } catch (error) {
      if (!String(error.message).includes('intentional-remote-rollback-check')) {
        throw error;
      }
    }

    const rolledBack = await execute({
      sql: 'SELECT 1 FROM members WHERE user_id = ?',
      args: [rollbackUserId]
    });
    if (rolledBack.rows.length !== 0) {
      throw new Error('Remote transaction rollback left a test member behind.');
    }

    await ensureMember(userId, 'zarts-remote-smoke', new Date().toISOString());
    memberCreated = true;
    await withTransaction(tx => addPointLedgerEntry(tx, {
      userId,
      sourceType: 'manual_adjustment',
      sourceId: 'remote-smoke',
      points: 1,
      reason: 'Disposable remote Turso smoke test'
    }));
    if (await getMemberAarPoints(userId) !== 1) {
      throw new Error('Remote AAR Points ledger write/read failed.');
    }

    await execute({
      sql: `
        INSERT INTO aar_resource_awards (user_id, report_id, details_json)
        VALUES (?, 900000001, '{"geneSeed":"Yes","armouryData":2}')
      `,
      args: [userId]
    });
    await execute({
      sql: `
        INSERT INTO hunt_point_awards
          (challenge_key, user_id, submission_id, points_awarded, details_json)
        VALUES ('remote-smoke-challenge', ?, 900000002, 1, '{"geneSeed":"Yes","armouryData":1}')
      `,
      args: [userId]
    });
    await execute({
      sql: `
        INSERT INTO hunt_reward_claims
          (challenge_key, user_id, submission_id, role_id)
        VALUES ('remote-smoke-challenge', ?, 900000002, 'remote-smoke-role')
      `,
      args: [userId]
    });

    await deleteMemberData(userId);
    memberCreated = false;

    const leftovers = await execute({
      sql: `
        SELECT
          (SELECT COUNT(*) FROM members WHERE user_id = ?) AS member_count,
          (SELECT COUNT(*) FROM aar_point_ledger WHERE user_id = ?) AS point_count,
          (SELECT COUNT(*) FROM aar_resource_awards WHERE user_id = ?) AS aar_resource_count,
          (SELECT COUNT(*) FROM hunt_point_awards WHERE user_id = ?) AS hunt_point_count,
          (SELECT COUNT(*) FROM hunt_reward_claims WHERE user_id = ?) AS hunt_reward_count
      `,
      args: [userId, userId, userId, userId, userId]
    });
    const row = leftovers.rows[0];
    if (Object.values(row).some(value => Number(value) !== 0)) {
      throw new Error('Remote member-departure cascade test left personal records behind.');
    }

    console.log('Remote Turso smoke test passed: migrations, foreign keys, rollback, AAR Points and member-departure cleanup.');
  } finally {
    if (memberCreated) {
      try {
        await deleteMemberData(userId);
      } catch (error) {
        console.error('Remote smoke-test cleanup failed:', error);
      }
    }
    await closeDatabase();
  }
}

main().catch(error => {
  console.error('Remote Turso smoke test failed:', error);
  process.exitCode = 1;
});
