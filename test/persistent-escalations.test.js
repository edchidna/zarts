'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const database = require('../src/database/client');
const { runMigrations } = require('../src/database/migrations');
const aar = require('../src/database/repositories/aar');
const hunts = require('../src/database/repositories/hunts');
const scheduler = require('../src/database/repositories/scheduler');
const { buildReportEscalationContent } = require('../src/jobs/pending-report-notifications');

test('AAR and Hunt submissions create durable one-hour escalation deadlines and review cancels pending tasks', async () => {
  await database.initializeDatabase({ url: 'file::memory:' });
  try {
    await runMigrations();
    await database.execute({
      sql: "INSERT INTO members (user_id, guild_id, joined_at) VALUES ('escalation-submitter', 'guild-test', CURRENT_TIMESTAMP), ('escalation-reviewer', 'guild-test', CURRENT_TIMESTAMP)"
    });

    const reportId = await aar.createAarReport({
      submitterId: 'escalation-submitter',
      guildId: 'guild-test',
      gameMode: 'operations',
      difficulty: 'Substantial',
      details: { operation: 'Inferno' },
      pointsPerParticipant: 2,
      participantIds: ['escalation-submitter'],
      evidence: [{ fileName: 'aar.png', fileUrl: 'https://example.invalid/aar.png' }]
    });

    const huntResult = await hunts.createHuntSubmission({
      challengeKey: 'scheduler_test_hunt',
      submitterId: 'escalation-submitter',
      reviewChannelId: 'hunt-review-channel',
      completerIds: ['escalation-submitter'],
      participantIds: ['escalation-submitter'],
      details: {},
      pointsPerParticipant: 3,
      evidence: [{ fileName: 'hunt.png', fileUrl: 'https://example.invalid/hunt.png' }]
    });

    const deadlines = await database.execute({
      sql: "SELECT report_type, report_id, CAST((julianday(due_at) - julianday(created_at)) * 86400 AS INTEGER) AS seconds_until_due FROM pending_report_escalations ORDER BY report_type"
    });
    assert.equal(deadlines.rows.length, 2);
    assert.deepEqual(deadlines.rows.map(row => row.report_type), ['aar', 'hunt']);
    for (const row of deadlines.rows) {
      assert.ok(Number(row.seconds_until_due) >= 3590);
      assert.ok(Number(row.seconds_until_due) <= 3610);
    }

    await database.execute({
      sql: "UPDATE pending_report_escalations SET due_at = datetime('now', '-1 minute')"
    });
    const claimed = await scheduler.claimDueReportEscalations('test-lock');
    assert.equal(claimed.length, 2);
    assert.deepEqual(claimed.map(row => row.report_type).sort(), ['aar', 'hunt']);

    await scheduler.markReportEscalationError('aar', reportId, 'simulated send failure', 'test-lock');
    const retry = await database.execute({
      sql: "SELECT attempt_count, last_error, lock_token FROM pending_report_escalations WHERE report_type = 'aar' AND report_id = ?",
      args: [reportId]
    });
    assert.equal(Number(retry.rows[0].attempt_count), 1);
    assert.equal(retry.rows[0].last_error, 'simulated send failure');
    assert.equal(retry.rows[0].lock_token, null);

    const aarReview = await aar.reviewAarReport({
      reportId,
      reviewerId: 'escalation-reviewer',
      decision: 'rejected'
    });
    assert.equal(aarReview.status, 'rejected');

    const huntReview = await hunts.reviewHuntSubmission({
      submissionId: huntResult.submissionId,
      reviewerId: 'escalation-reviewer',
      decision: 'rejected'
    });
    assert.equal(huntReview.status, 'rejected');

    const remaining = await database.execute({
      sql: "SELECT COUNT(*) AS count FROM pending_report_escalations WHERE status = 'pending'"
    });
    assert.equal(Number(remaining.rows[0].count), 0);
  } finally {
    await database.closeDatabase();
  }
});

test('AAR and Hunt escalation notices include their review link and both officer role mentions', () => {
  const config = {
    discord: { guildId: 'guild-test' },
    channels: {
      reportOverview: 'aar-overview-channel',
      aarReview: 'aar-review-channel',
      huntReview: 'hunt-review-channel'
    },
    roles: { nco: 'nco-role', highOfficer: 'high-officer-role' }
  };

  const aarNotice = buildReportEscalationContent({
    report_type: 'aar',
    report_id: 42,
    category: 'operations',
    submitter_id: 'member-1',
    review_message_id: 'aar-review-message',
    overview_message_id: 'aar-overview-message'
  }, config, '[ZARTS-AAR-ESCALATION:42]');

  assert.match(aarNotice.content, /Pending AAR \*\*#42\*\* \(OPERATIONS\)/);
  assert.match(aarNotice.content, /<@&nco-role>/);
  assert.match(aarNotice.content, /<@&high-officer-role>/);
  assert.match(aarNotice.content, /aar-overview-channel\/aar-overview-message/);

  const huntNotice = buildReportEscalationContent({
    report_type: 'hunt',
    report_id: 43,
    challenge_key: 'scheduler_test_hunt',
    submitter_id: 'member-2',
    review_message_id: 'hunt-review-message',
    report_status: 'flagged'
  }, config, '[ZARTS-HUNT-ESCALATION:43]');

  assert.match(huntNotice.content, /Pending Hunt \*\*#43\*\*/);
  assert.match(huntNotice.content, /Status: \*\*FLAGGED\*\*/);
  assert.match(huntNotice.content, /<@&nco-role>/);
  assert.match(huntNotice.content, /<@&high-officer-role>/);
  assert.match(huntNotice.content, /hunt-review-channel\/hunt-review-message/);
});
