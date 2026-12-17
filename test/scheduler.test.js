'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  nextHourlyRun,
  nextWednesdayNoonWib,
  nextFirstOfMonthNoonWib,
  firstOfCurrentMonthNoonWib,
  parseDatabaseTimestamp
} = require('../src/jobs/scheduler');

test('the retained next-hour helper aligns to the next hour', () => {
  assert.equal(
    nextHourlyRun(new Date('2026-12-13T10:23:45.000Z')).toISOString(),
    '2026-12-13T11:00:00.000Z'
  );
});

test('weekly leaderboard is scheduled Wednesday at 12:00 WIB', () => {
  assert.equal(
    nextWednesdayNoonWib(new Date('2026-12-13T10:00:00.000Z')).toISOString(),
    '2026-12-16T05:00:00.000Z'
  );
  assert.equal(
    nextWednesdayNoonWib(new Date('2026-12-16T04:59:00.000Z')).toISOString(),
    '2026-12-16T05:00:00.000Z'
  );
  assert.equal(
    nextWednesdayNoonWib(new Date('2026-12-16T05:00:00.000Z')).toISOString(),
    '2026-12-23T05:00:00.000Z'
  );
});

test('monthly audit reminder is scheduled on the first at 12:00 WIB', () => {
  assert.equal(
    nextFirstOfMonthNoonWib(new Date('2026-12-01T04:59:00.000Z')).toISOString(),
    '2026-12-01T05:00:00.000Z'
  );
  assert.equal(
    nextFirstOfMonthNoonWib(new Date('2026-12-01T05:00:00.000Z')).toISOString(),
    '2027-01-01T05:00:00.000Z'
  );
});

test('first startup after the monthly reminder time runs the missed reminder immediately', () => {
  assert.equal(
    firstOfCurrentMonthNoonWib(new Date('2026-12-01T05:01:00.000Z')).toISOString(),
    '2026-12-01T05:00:00.000Z'
  );
  assert.equal(
    firstOfCurrentMonthNoonWib(new Date('2026-12-20T10:00:00.000Z')).toISOString(),
    '2026-12-01T05:00:00.000Z'
  );
  assert.equal(
    firstOfCurrentMonthNoonWib(new Date('2026-12-01T04:59:00.000Z')).toISOString(),
    '2026-12-01T05:00:00.000Z'
  );
});

test('database timestamps are interpreted as UTC', () => {
  assert.equal(
    parseDatabaseTimestamp('2026-12-13 10:00:00').toISOString(),
    '2026-12-13T10:00:00.000Z'
  );
});
