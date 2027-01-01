'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const database = require('../src/database/client');
const { runMigrations } = require('../src/database/migrations');
const { ensureMember } = require('../src/database/repositories/members');
const {
  createAarReport,
  attachAarReviewReferences,
  getAarReviewDataByMessageId,
  reviewAarReport
} = require('../src/database/repositories/aar');
const {
  ISOLATED_USER_ID,
  getAwardablePoints,
  getMemberAarPoints,
  adjustAarPoints
} = require('../src/database/repositories/points');

test('isolated-user restriction applies only to positive awards for the designated Discord ID', () => {
  assert.equal(ISOLATED_USER_ID, '616643491635658786');
  assert.equal(getAwardablePoints(ISOLATED_USER_ID, 15), 0);
  assert.equal(getAwardablePoints(ISOLATED_USER_ID, 0), 0);
  assert.equal(getAwardablePoints(ISOLATED_USER_ID, -5), -5);
  assert.equal(getAwardablePoints('ordinary-member', 15), 15);
  assert.equal(getAwardablePoints('ordinary-member', -5), -5);
});

test('approved AAR keeps its calculated points visible but awards the isolated user zero', async () => {
  try {
    await database.initializeDatabase({ url: 'file::memory:' });
    await runMigrations();

    const ordinaryUserId = 'ordinary-aar-member';
    await ensureMember(ISOLATED_USER_ID, 'guild-1');
    await ensureMember(ordinaryUserId, 'guild-1');

    const reportId = await createAarReport({
      submitterId: ISOLATED_USER_ID,
      participantIds: [ordinaryUserId],
      guildId: 'guild-1',
      gameMode: 'operations',
      operationName: 'Inferno',
      difficulty: 'Absolute',
      pointsPerParticipant: 15,
      details: { geneSeed: 'Yes', armouryData: 3 },
      evidence: [{ fileName: 'proof.png', fileUrl: 'https://example.com/proof.png' }]
    });
    await attachAarReviewReferences(reportId, {
      messageId: 'isolated-user-review-card',
      evidenceThreadId: null
    });

    const result = await reviewAarReport({
      reportId,
      reviewerId: 'reviewing-officer',
      decision: 'approved'
    });

    assert.equal(result.status, 'approved');
    const isolatedChange = result.pointChanges.find(change => change.userId === ISOLATED_USER_ID);
    const ordinaryChange = result.pointChanges.find(change => change.userId === ordinaryUserId);

    assert.equal(isolatedChange.calculatedPoints, 15);
    assert.equal(isolatedChange.awardedPoints, 0);
    assert.equal(isolatedChange.newTotal, 0);
    assert.equal(ordinaryChange.calculatedPoints, 15);
    assert.equal(ordinaryChange.awardedPoints, 15);
    assert.equal(ordinaryChange.newTotal, 15);

    const reviewData = await getAarReviewDataByMessageId('isolated-user-review-card');
    assert.equal(Number(reviewData.points_per_participant), 15);
    assert.equal(await getMemberAarPoints(ISOLATED_USER_ID), 0);
    assert.equal(await getMemberAarPoints(ordinaryUserId), 15);

    const resourceAward = await database.execute({
      sql: 'SELECT user_id FROM aar_resource_awards WHERE user_id = ? AND report_id = ?',
      args: [ISOLATED_USER_ID, reportId]
    });
    assert.equal(resourceAward.rows.length, 1);
  } finally {
    await database.closeDatabase();
  }
});

test('manual positive point adjustments cannot award points to the isolated user', async () => {
  try {
    await database.initializeDatabase({ url: 'file::memory:' });
    await runMigrations();
    await ensureMember(ISOLATED_USER_ID, 'guild-1');

    const result = await adjustAarPoints({
      userId: ISOLATED_USER_ID,
      points: 10,
      reason: 'Isolated-user guard test',
      actorUserId: 'reviewing-officer'
    });

    assert.equal(result.appliedPoints, 0);
    assert.equal(result.total, 0);
    assert.equal(await getMemberAarPoints(ISOLATED_USER_ID), 0);
  } finally {
    await database.closeDatabase();
  }
});

test('deferred Neophyte Brotherhood rewards also exclude only the isolated user', async () => {
  try {
    await database.initializeDatabase({ url: 'file::memory:' });
    await runMigrations();

    const completerId = 'neophyte-completer';
    const ordinaryBrotherId = 'ordinary-neophyte-brother';
    await ensureMember(ISOLATED_USER_ID, 'guild-1');
    await ensureMember(completerId, 'guild-1');
    await ensureMember(ordinaryBrotherId, 'guild-1');

    const { createTrialSubmission, reviewTrialSubmission, finalizeNeophyteTrialApproval } =
      require('../src/database/repositories/trials');
    const submissionId = await createTrialSubmission({
      trialSystem: 'neophyte',
      trialKey: 'trial_1',
      submitterId: completerId,
      completerIds: [completerId],
      participantIds: [completerId, ISOLATED_USER_ID, ordinaryBrotherId],
      details: {},
      pointsPerApplicant: 0,
      evidence: [{ fileName: 'trial-proof.png', fileUrl: 'https://example.com/trial-proof.png' }]
    });

    const reviewed = await reviewTrialSubmission({
      submissionId,
      reviewerId: 'reviewing-officer',
      decision: 'approved',
      deferNeophytePostReview: true
    });
    assert.equal(reviewed.status, 'approved');

    const finalized = await finalizeNeophyteTrialApproval({
      submissionId,
      reviewerId: 'reviewing-officer',
      brotherhoodMemberRoleStatuses: {
        [ISOLATED_USER_ID]: false,
        [ordinaryBrotherId]: false
      },
      completerNeophyteRoleStatuses: {
        [completerId]: false
      }
    });

    assert.equal(finalized.status, 'finalized');
    const isolatedChange = finalized.pointChanges.find(change => change.userId === ISOLATED_USER_ID);
    const ordinaryChange = finalized.pointChanges.find(change => change.userId === ordinaryBrotherId);
    assert.equal(isolatedChange.awardedPoints, 0);
    assert.equal(ordinaryChange.awardedPoints, 2);
    assert.equal(await getMemberAarPoints(ISOLATED_USER_ID), 0);
    assert.equal(await getMemberAarPoints(ordinaryBrotherId), 2);
  } finally {
    await database.closeDatabase();
  }
});
