'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const database = require('../src/database/client');
const { runMigrations } = require('../src/database/migrations');
const { ensureMember } = require('../src/database/repositories/members');
const { checkKeshigTrialEligibility } = require('../src/features/trials/eligibility');
const {
  GOLDEN_MAPS,
  createKeshigSubmissionDraft,
  getKeshigSubmissionDraft,
  updateKeshigSubmissionDraftMembers,
  deleteKeshigSubmissionDraft,
  createKeshigSubmission,
  reviewKeshigSubmission
} = require('../src/database/repositories/keshig');

const EVIDENCE = [{
  fileName: 'proof.png',
  fileUrl: 'https://example.com/proof.png',
  contentType: 'image/png',
  fileSize: 128
}];

async function submitAndApprove(trialKey, submitterId, completerIds, participantIds, details) {
  const submissionId = await createKeshigSubmission({
    trialKey, submitterId, completerIds, participantIds, details, evidence: EVIDENCE
  });
  const result = await reviewKeshigSubmission({
    submissionId, reviewerId: 'nco-reviewer', decision: 'approved'
  });
  assert.equal(result.status, 'approved');
  return { submissionId, result };
}

test('Keshig progression is individual, approval-only, duplicate-safe and capped', async () => {
  try {
    await database.initializeDatabase({ url: 'file::memory:' });
    const migrations = await runMigrations();
    assert.equal(migrations.at(-1), '036');

    for (const userId of [
      'keshig-submitter', 'keshig-reviewer', 'ebon-member',
      'defeat-member', 'golden-member-a', 'golden-member-b'
    ]) {
      await ensureMember(userId, 'guild-keshig', '2026-01-01T00:00:00.000Z');
    }

    await database.execute({
      sql: `INSERT INTO aar_point_ledger (user_id, source_type, source_id, points)
        VALUES ('ebon-member', 'manual_adjustment', 'ebon-eligibility-points', 500),
               ('golden-member-a', 'manual_adjustment', 'golden-eligibility-points', 1500)`
    });
    const rankRoles = {
      veteran: 'role-veteran',
      bladeguardVeteran: 'role-bladeguard',
      sternguardVeteran: 'role-sternguard'
    };
    const ebonEligibility = await checkKeshigTrialEligibility(
      'ebon-member', 'ebon_keshig', rankRoles, ['role-veteran']
    );
    assert.equal(ebonEligibility.eligible, true);
    const ebonWrongRank = await checkKeshigTrialEligibility(
      'ebon-member', 'ebon_keshig', rankRoles, ['role-bladeguard']
    );
    assert.equal(ebonWrongRank.eligible, false);
    const goldenEligibility = await checkKeshigTrialEligibility(
      'golden-member-a', 'golden_keshig', rankRoles, ['role-bladeguard']
    );
    assert.equal(goldenEligibility.eligible, true);
    const goldenWrongRank = await checkKeshigTrialEligibility(
      'golden-member-a', 'golden_keshig', rankRoles, ['role-veteran']
    );
    assert.equal(goldenWrongRank.eligible, false);

    const draftToken = await createKeshigSubmissionDraft({
      userId: 'keshig-submitter',
      trialKey: 'golden_keshig',
      completerIds: ['golden-member-a', 'golden-member-b']
    });
    const initialDraft = await getKeshigSubmissionDraft(draftToken, 'keshig-submitter');
    assert.deepEqual(initialDraft.completerIds, ['golden-member-a', 'golden-member-b']);
    assert.equal(await updateKeshigSubmissionDraftMembers(
      draftToken, 'keshig-submitter', ['golden-member-a', 'golden-member-b']
    ), true);
    const updatedDraft = await getKeshigSubmissionDraft(draftToken, 'keshig-submitter');
    assert.deepEqual(updatedDraft.brotherhoodMemberIds, ['golden-member-a', 'golden-member-b']);
    await deleteKeshigSubmissionDraft(draftToken, 'keshig-submitter');
    assert.equal(await getKeshigSubmissionDraft(draftToken, 'keshig-submitter'), null);

    assert.deepEqual(GOLDEN_MAPS, [
      'Inferno', 'Decapitation', 'Vox Liberatis', 'Reliquary',
      'Fall of Atreus', 'Ballistic Engine', 'Termination', 'Obelisk',
      'Exfiltration', 'Vortex', 'Reclamation', 'Disruption', 'Purgation'
    ]);

    for (let win = 0; win < 6; win += 1) {
      const { submissionId } = await submitAndApprove(
        'ebon_keshig',
        'keshig-submitter',
        ['ebon-member'],
        ['ebon-member'],
        { gameMode: 'Seize Ground', result: 'Victory' }
      );
      const duplicate = await reviewKeshigSubmission({
        submissionId, reviewerId: 'keshig-reviewer', decision: 'approved'
      });
      assert.equal(duplicate.status, 'already_reviewed');
    }

    const ebon = await database.execute({
      sql: "SELECT victories FROM keshig_ebon_progress WHERE user_id = 'ebon-member'"
    });
    assert.equal(Number(ebon.rows[0].victories), 5);

    await submitAndApprove(
      'ebon_keshig',
      'keshig-submitter',
      ['defeat-member'],
      ['defeat-member'],
      { gameMode: 'Annihilation', result: 'Defeat' }
    );
    const defeat = await database.execute({
      sql: "SELECT victories FROM keshig_ebon_progress WHERE user_id = 'defeat-member'"
    });
    assert.equal(defeat.rows.length, 0);

    await submitAndApprove(
      'golden_keshig',
      'keshig-submitter',
      ['golden-member-a'],
      ['golden-member-a'],
      { mapName: 'Decapitation', geneSeed: 'Yes', armouryData: 2, difficulty: 'Absolute' }
    );

    const { result: mixedResult } = await submitAndApprove(
      'golden_keshig',
      'keshig-submitter',
      ['golden-member-a', 'golden-member-b'],
      ['golden-member-a', 'golden-member-b'],
      { mapName: 'Decapitation', geneSeed: 'No', armouryData: 1, difficulty: 'Absolute' }
    );
    const memberA = mixedResult.progression.find(item => item.userId === 'golden-member-a');
    const memberB = mixedResult.progression.find(item => item.userId === 'golden-member-b');
    assert.deepEqual(memberA.completedMaps, ['Decapitation']);
    assert.equal(memberA.newlyCompleted, false);
    assert.deepEqual(memberB.completedMaps, ['Decapitation']);
    assert.equal(memberB.newlyCompleted, true);

    const rejectedSubmission = await createKeshigSubmission({
      trialKey: 'golden_keshig',
      submitterId: 'keshig-submitter',
      completerIds: ['golden-member-b'],
      participantIds: ['golden-member-b'],
      details: { mapName: 'Inferno', geneSeed: 'No', armouryData: 0, difficulty: 'Absolute' },
      evidence: EVIDENCE
    });
    const pendingMap = await database.execute({
      sql: "SELECT map_name FROM keshig_golden_progress WHERE user_id = 'golden-member-b' AND map_name = 'Inferno'"
    });
    assert.equal(pendingMap.rows.length, 0);
    const rejected = await reviewKeshigSubmission({
      submissionId: rejectedSubmission,
      reviewerId: 'keshig-reviewer',
      decision: 'rejected'
    });
    assert.equal(rejected.status, 'rejected');
    const rejectedMap = await database.execute({
      sql: "SELECT map_name FROM keshig_golden_progress WHERE user_id = 'golden-member-b' AND map_name = 'Inferno'"
    });
    assert.equal(rejectedMap.rows.length, 0);

    const audit = await database.execute({
      sql: `SELECT COUNT(*) AS count FROM audit_log
        WHERE event_type = 'keshig_trial_approved'
          AND json_extract(details_json, '$.trialSystem') = 'keshig'`
    });
    assert.equal(Number(audit.rows[0].count), 9);

    const points = await database.execute({
      sql: "SELECT COUNT(*) AS count FROM aar_point_ledger WHERE source_type = 'trial_submission' AND user_id IN ('ebon-member', 'defeat-member', 'golden-member-a', 'golden-member-b')"
    });
    assert.equal(Number(points.rows[0].count), 0);
  } finally {
    await database.closeDatabase();
  }
});
