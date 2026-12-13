'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getWeeklyLeaderboardPeriod } = require('../src/database/repositories/points');

test('weekly leaderboard period starts Wednesday at 12:00 WIB', () => {
  const beforeReset = getWeeklyLeaderboardPeriod(new Date('2026-12-16T04:59:59.000Z'));
  assert.deepEqual(beforeReset, {
    start: '2026-12-09 05:00:00',
    end: '2026-12-16 05:00:00'
  });

  const atReset = getWeeklyLeaderboardPeriod(new Date('2026-12-16T05:00:00.000Z'));
  assert.deepEqual(atReset, {
    start: '2026-12-16 05:00:00',
    end: '2026-12-23 05:00:00'
  });

  const afterReset = getWeeklyLeaderboardPeriod(new Date('2026-12-16T05:00:01.000Z'));
  assert.deepEqual(afterReset, atReset);
});

test('weekly leaderboard period handles dates before Wednesday in the same week', () => {
  const period = getWeeklyLeaderboardPeriod(new Date('2026-12-14T10:00:00.000Z'));
  assert.deepEqual(period, {
    start: '2026-12-09 05:00:00',
    end: '2026-12-16 05:00:00'
  });
});

test('weekly leaderboard period rejects invalid dates', () => {
  assert.throws(
    () => getWeeklyLeaderboardPeriod(new Date('invalid')),
    /valid date/
  );
});

test('weekly leaderboard SQL includes approved AAR reports only inside the current period', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const database = require('../src/database/client');
  const { runMigrations } = require('../src/database/migrations');
  const { ensureMember } = require('../src/database/repositories/members');
  const { getWeeklyLeaderboard } = require('../src/database/repositories/points');

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zarts-weekly-'));
  try {
    await database.initializeDatabase({ url: `file:${path.join(directory, 'weekly.db')}` });
    await runMigrations();
    await ensureMember('weekly-alpha', 'guild-1');
    await ensureMember('weekly-beta', 'guild-1');
    await ensureMember('weekly-inactive', 'guild-1');

    await database.execute({
      sql: `
        INSERT INTO aar_point_ledger
          (user_id, source_type, source_id, points, created_at)
        VALUES
          ('weekly-alpha', 'aar_report', 'aar-1', 10, '2026-12-16 05:00:00'),
          ('weekly-alpha', 'trial_submission', 'trial-1', 5, '2026-12-17 08:00:00'),
          ('weekly-alpha', 'hunt', 'hunt-1', 3, '2026-12-18 08:00:00'),
          ('weekly-alpha', 'manual_adjustment', 'manual-1', 99, '2026-12-18 09:00:00'),
          ('weekly-alpha', 'aar_report', 'aar-old', 500, '2026-12-16 04:59:59'),
          ('weekly-alpha', 'aar_report', 'aar-end', 50, '2026-12-23 05:00:00'),
          ('weekly-beta', 'hunt', 'hunt-2', 20, '2026-12-19 08:00:00'),
          ('weekly-beta', 'aar_report', 'aar-2', 7.5, '2026-12-19 08:00:00')
      `
    });

    const entries = await getWeeklyLeaderboard(10, new Date('2026-12-20T00:00:00.000Z'));
    assert.deepEqual(entries, [
      { position: 1, userId: 'weekly-alpha', mainRankKey: 'neophyte', points: 10 },
      { position: 2, userId: 'weekly-beta', mainRankKey: 'neophyte', points: 7.5 }
    ]);
  } finally {
    await database.closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
