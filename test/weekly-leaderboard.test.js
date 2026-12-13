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
