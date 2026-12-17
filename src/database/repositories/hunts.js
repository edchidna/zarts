'use strict';

const { execute, withTransaction } = require('../client');
const { addPointLedgerEntry } = require('./points');

function normalizeIds(ids, label) {
  if (!Array.isArray(ids)) throw new TypeError(`${label} must be an array.`);
  return [...new Set(ids.filter(id => typeof id === 'string' && id.length > 0))];
}

async function createHuntSubmission(input) {
  if (!input?.challengeKey || !input.submitterId || !input.reviewChannelId) {
    throw new TypeError('Challenge, submitter and Hunt review channel are required.');
  }
  if (!Number.isFinite(input.pointsPerParticipant) || input.pointsPerParticipant < 0) {
    throw new TypeError('A configured non-negative Hunt point value is required.');
  }

  const completerIds = normalizeIds(input.completerIds, 'Completers');
  const participantIds = normalizeIds([input.submitterId, ...(input.participantIds || [])], 'Participants');
  const evidence = input.evidence || [];

  if (completerIds.length < 1 || completerIds.length > 3) {
    throw new RangeError('Select between one and three challenge completers.');
  }
  if (participantIds.length < 1 || participantIds.length > 3) {
    throw new RangeError('A Hunt squad must contain between one and three unique participants.');
  }
  if (completerIds.some(id => !participantIds.includes(id))) {
    throw new TypeError('Every challenge completer must also be a participant.');
  }
  if (evidence.length < 1 || evidence.length > 6) {
    throw new RangeError('A Hunt requires between one and six evidence files.');
  }

  return withTransaction(async tx => {
    const priorResult = await tx.execute({
      sql: `
        SELECT id, challenge_key, submitter_id, participants_json,
               completers_json, details_json, review_message_id, submitted_at
        FROM hunt_submissions
        WHERE challenge_key = ?
          AND status IN ('pending', 'flagged', 'approved')
        ORDER BY id DESC
      `,
      args: [input.challengeKey]
    });

    const currentSquad = [...participantIds].sort();
    const matches = [];
    for (const prior of priorResult.rows) {
      let priorParticipants;
      let priorCompleters;
      let priorDetails;
      try {
        priorParticipants = normalizeIds(JSON.parse(prior.participants_json || '[]'), 'Prior participants');
        priorCompleters = normalizeIds(JSON.parse(prior.completers_json || '[]'), 'Prior completers');
        priorDetails = JSON.parse(prior.details_json || '{}');
      } catch (error) {
        console.warn(`Skipping malformed participant data for prior Hunt #${prior.id}:`, error.message);
        continue;
      }
      if (priorParticipants.length === 0) continue;
      const priorSquad = [...priorParticipants].sort();
      const matchedMemberIds = currentSquad.filter(userId => priorParticipants.includes(userId));
      if (matchedMemberIds.length === 0) continue;
      const sameSquad = currentSquad.length === priorSquad.length &&
        currentSquad.every((userId, index) => userId === priorSquad[index]);
      matches.push({
        submissionId: Number(prior.id),
        challengeKey: String(prior.challenge_key),
        participants: priorParticipants,
        completers: priorCompleters,
        details: priorDetails,
        reviewMessageId: prior.review_message_id || null,
        submittedAt: prior.submitted_at || null,
        matchedMemberIds,
        sameSquad
      });
    }

    matches.sort((a, b) =>
      Number(b.sameSquad) - Number(a.sameSquad) ||
      b.matchedMemberIds.length - a.matchedMemberIds.length ||
      b.submissionId - a.submissionId
    );
    const duplicateIds = matches.map(match => match.submissionId);
    const duplicateMatch = matches[0] || null;
    const safetyFlag = duplicateMatch
      ? `Participant overlap with prior Hunt #${duplicateMatch.submissionId}${duplicateMatch.sameSquad ? ' (exact squad match)' : ''}.`
      : null;
    const safetyMetadata = duplicateMatch ? {
      previousSubmissionId: duplicateMatch.submissionId,
      previousChallengeKey: duplicateMatch.challengeKey,
      previousParticipants: duplicateMatch.participants,
      previousCompleters: duplicateMatch.completers,
      previousDetails: duplicateMatch.details,
      previousReviewMessageId: duplicateMatch.reviewMessageId,
      previousSubmittedAt: duplicateMatch.submittedAt,
      matchedMemberIds: duplicateMatch.matchedMemberIds,
      sameSquad: duplicateMatch.sameSquad,
      currentParticipants: participantIds,
      currentCompleters: completerIds
    } : null;

    const inserted = await tx.execute({
      sql: `
        INSERT INTO hunt_submissions
          (challenge_key, submitter_id, completers_json, participants_json,
           details_json, points_per_participant, reward_role_id,
           double_aar_applied, status, safety_flag)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        input.challengeKey,
        input.submitterId,
        JSON.stringify(completerIds),
        JSON.stringify(participantIds),
        JSON.stringify(input.details || {}),
        input.pointsPerParticipant,
        input.rewardRoleId || null,
        input.doubleAarApplied ? 1 : 0,
        safetyFlag ? 'flagged' : 'pending',
        safetyFlag
      ]
    });
    const submissionId = Number(inserted.lastInsertRowid);

    await tx.execute({
      sql: 'INSERT INTO hunt_escalations (submission_id) VALUES (?)',
      args: [submissionId]
    });
    await tx.execute({
      sql: "INSERT INTO pending_report_escalations (report_type, report_id, due_at) SELECT 'hunt', id, datetime(submitted_at, '+1 hour') FROM hunt_submissions WHERE id = ?",
      args: [submissionId]
    });
    if (safetyMetadata) {
      await tx.execute({
        sql: `INSERT INTO hunt_safety_alerts
          (submission_id, previous_submission_id, metadata_json)
          VALUES (?, ?, ?)`,
        args: [submissionId, safetyMetadata.previousSubmissionId, JSON.stringify(safetyMetadata)]
      });
    }

    for (const userId of participantIds) {
      await tx.execute({
        sql: `
          INSERT INTO hunt_participants (submission_id, user_id, is_completer)
          VALUES (?, ?, ?)
        `,
        args: [submissionId, userId, completerIds.includes(userId) ? 1 : 0]
      });
    }

    for (const file of evidence) {
      if (!file?.fileName || !file?.fileUrl) {
        throw new TypeError('Each Hunt evidence item requires a file name and URL.');
      }
      await tx.execute({
        sql: `
          INSERT INTO hunt_evidence
            (submission_id, file_name, file_url, content_type, file_size)
          VALUES (?, ?, ?, ?, ?)
        `,
        args: [
          submissionId,
          file.fileName,
          file.fileUrl,
          file.contentType || null,
          Number.isInteger(file.fileSize) ? file.fileSize : null
        ]
      });
    }

    return { submissionId, status: safetyFlag ? 'flagged' : 'pending', duplicateIds, duplicateMatch, safetyFlag, safetyMetadata };
  });
}

async function getHuntSubmissionByMessageId(messageId) {
  const result = await execute({
    sql: 'SELECT * FROM hunt_submissions WHERE review_message_id = ? LIMIT 1',
    args: [messageId]
  });
  return result.rows[0] || null;
}

async function getHuntReviewDataByMessageId(messageId) {
  const submission = await getHuntSubmissionByMessageId(messageId);
  if (!submission) return null;
  const [participantsResult, evidenceResult] = await Promise.all([
    execute({
      sql: 'SELECT user_id, is_completer FROM hunt_participants WHERE submission_id = ? ORDER BY rowid',
      args: [Number(submission.id)]
    }),
    execute({
      sql: 'SELECT attachment_id, file_name, file_url, content_type, file_size FROM hunt_evidence WHERE submission_id = ? ORDER BY rowid',
      args: [Number(submission.id)]
    })
  ]);
  const participants = participantsResult.rows.map(row => ({
    userId: String(row.user_id),
    isCompleter: Number(row.is_completer) === 1
  }));
  return {
    ...submission,
    participantIds: participants.map(item => item.userId),
    completerIds: participants.filter(item => item.isCompleter).map(item => item.userId),
    evidence: evidenceResult.rows.map(row => ({
      id: row.attachment_id,
      name: row.file_name,
      url: row.file_url,
      contentType: row.content_type,
      size: row.file_size
    }))
  };
}

async function updateHuntEvidenceArchive(submissionId, archivedFiles) {
  if (!Array.isArray(archivedFiles)) throw new TypeError('Archived Hunt evidence must be an array.');

  await withTransaction(async tx => {
    for (const file of archivedFiles) {
      await tx.execute({
        sql: `
          UPDATE hunt_evidence
          SET attachment_id = ?, file_url = ?, content_type = ?, file_size = ?
          WHERE submission_id = ? AND file_name = ?
        `,
        args: [
          file.attachmentId || null,
          file.fileUrl,
          file.contentType || null,
          Number.isInteger(file.fileSize) ? file.fileSize : null,
          submissionId,
          file.fileName
        ]
      });
    }
  });
}

async function attachHuntOverviewReference(submissionId, overviewMessageId) {
  await execute({
    sql: 'UPDATE hunt_submissions SET overview_message_id = ? WHERE id = ?',
    args: [overviewMessageId || null, submissionId]
  });
}

async function attachHuntReviewReferences(submissionId, { messageId, evidenceThreadId }) {
  await execute({
    sql: `
      UPDATE hunt_submissions
      SET review_message_id = ?, evidence_thread_id = ?
      WHERE id = ? AND status IN ('pending', 'flagged')
    `,
    args: [messageId || null, evidenceThreadId || null, submissionId]
  });
}

async function reviewHuntSubmission({ submissionId, reviewerId, decision, rejectionReason = null }) {
  if (!Number.isInteger(Number(submissionId)) || !reviewerId) {
    throw new TypeError('A valid Hunt submission ID and reviewer are required.');
  }
  if (!['approved', 'rejected'].includes(decision)) {
    throw new TypeError('Decision must be approved or rejected.');
  }

  return withTransaction(async tx => {
    const result = await tx.execute({
      sql: 'SELECT * FROM hunt_submissions WHERE id = ?',
      args: [Number(submissionId)]
    });
    const submission = result.rows[0];
    if (!submission) return { status: 'not_found' };
    if (!['pending', 'flagged'].includes(submission.status)) {
      return { status: 'already_reviewed' };
    }

    const participantsResult = await tx.execute({
      sql: 'SELECT user_id, is_completer FROM hunt_participants WHERE submission_id = ?',
      args: [Number(submissionId)]
    });
    const participants = participantsResult.rows.map(row => ({
      userId: String(row.user_id),
      isCompleter: Number(row.is_completer) === 1,
      pointsAwarded: false,
      rewardEligible: false
    }));
    if (participants.some(item => item.userId === reviewerId)) {
      return { status: 'self_review' };
    }

    const updated = await tx.execute({
      sql: `
        UPDATE hunt_submissions
        SET status = ?, reviewed_at = CURRENT_TIMESTAMP,
            reviewer_id = ?, rejection_reason = ?
        WHERE id = ? AND status IN ('pending', 'flagged')
      `,
      args: [
        decision,
        reviewerId,
        decision === 'rejected' ? rejectionReason : null,
        Number(submissionId)
      ]
    });
    if (Number(updated.rowsAffected || 0) !== 1) return { status: 'already_reviewed' };

    await tx.execute({
      sql: "DELETE FROM pending_report_escalations WHERE report_type = 'hunt' AND report_id = ? AND status = 'pending'",
      args: [Number(submissionId)]
    });
    await tx.execute({
      sql: "DELETE FROM hunt_escalations WHERE submission_id = ? AND status = 'pending'",
      args: [Number(submissionId)]
    });

    if (decision === 'approved') {
      for (const participant of participants) {
        const pointClaim = await tx.execute({
          sql: `
            INSERT OR IGNORE INTO hunt_point_awards
              (challenge_key, user_id, submission_id, points_awarded, details_json)
            VALUES (?, ?, ?, ?, ?)
          `,
          args: [
            String(submission.challenge_key),
            participant.userId,
            Number(submissionId),
            Number(submission.points_per_participant),
            String(submission.details_json || '{}')
          ]
        });
        const pointClaimCreated = Number(pointClaim.rowsAffected || 0) === 1;
        const previousPointsResult = await tx.execute({
          sql: 'SELECT COALESCE(SUM(points), 0) AS total FROM aar_point_ledger WHERE user_id = ?',
          args: [participant.userId]
        });
        const previousTotal = Number(previousPointsResult.rows[0]?.total || 0);
        let awardedPoints = 0;
        let ledgerEntryCreated = false;

        if (pointClaimCreated) {
          ledgerEntryCreated = await addPointLedgerEntry(tx, {
            userId: participant.userId,
            sourceType: 'hunt',
            sourceId: submissionId,
            points: Number(submission.points_per_participant),
            reason: `Approved Hunt submission #${submissionId}`,
            actorUserId: reviewerId
          });
          if (ledgerEntryCreated) awardedPoints = Number(submission.points_per_participant);
        }

        participant.pointsAwarded = pointClaimCreated && ledgerEntryCreated;
        participant.pointChange = {
          previousTotal,
          awardedPoints,
          newTotal: previousTotal + awardedPoints
        };

        if (participant.isCompleter && submission.reward_role_id) {
          const rewardClaim = await tx.execute({
            sql: `
              INSERT OR IGNORE INTO hunt_reward_claims
                (challenge_key, user_id, submission_id, role_id)
              VALUES (?, ?, ?, ?)
            `,
            args: [
              String(submission.challenge_key),
              participant.userId,
              Number(submissionId),
              String(submission.reward_role_id)
            ]
          });
          participant.rewardEligible = Number(rewardClaim.rowsAffected || 0) === 1;

          if (participant.rewardEligible) {
            await tx.execute({
              sql: `
                INSERT INTO hunt_reward_grants
                  (submission_id, user_id, role_id, grant_status)
                VALUES (?, ?, ?, 'pending')
                ON CONFLICT(submission_id, user_id, role_id) DO NOTHING
              `,
              args: [Number(submissionId), participant.userId, submission.reward_role_id]
            });
          }
        }
      }
    }

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, details_json)
        VALUES (?, ?, ?)
      `,
      args: [
        decision === 'approved' ? 'hunt_approved' : 'hunt_rejected',
        reviewerId,
        JSON.stringify({
          submissionId: Number(submissionId),
          participantIds: participants.map(item => item.userId),
          completerIds: participants.filter(item => item.isCompleter).map(item => item.userId),
          priorSafetyFlag: submission.safety_flag
        })
      ]
    });

    return {
      status: decision,
      safetyFlag: submission.safety_flag || null,
      participants,
      alreadyAwardedUserIds: participants
        .filter(item => decision === 'approved' && !item.pointsAwarded)
        .map(item => item.userId),
      alreadyRewardedUserIds: participants
        .filter(item => decision === 'approved' && submission.reward_role_id &&
          item.isCompleter && !item.rewardEligible)
        .map(item => item.userId),
      rewardRoleId: decision === 'approved' ? submission.reward_role_id : null
    };
  });
}

async function getHuntRewardGrant({ submissionId, userId, roleId }) {
  const result = await execute({
    sql: `
      SELECT id, submission_id, user_id, role_id, grant_status
      FROM hunt_reward_grants
      WHERE submission_id = ? AND user_id = ? AND role_id = ?
      LIMIT 1
    `,
    args: [submissionId, userId, roleId]
  });
  return result.rows[0] || null;
}

async function updateHuntRewardGrant({ submissionId, userId, roleId, status }) {
  if (!['granted', 'conflict', 'failed', 'revoked'].includes(status)) {
    throw new TypeError('Invalid Hunt reward grant status.');
  }
  await execute({
    sql: `
      UPDATE hunt_reward_grants
      SET grant_status = ?, granted_at = CASE WHEN ? = 'granted' THEN CURRENT_TIMESTAMP ELSE granted_at END
      WHERE submission_id = ? AND user_id = ? AND role_id = ?
    `,
    args: [status, status, submissionId, userId, roleId]
  });
}

module.exports = {
  createHuntSubmission,
  getHuntRewardGrant,
  getHuntSubmissionByMessageId,
  getHuntReviewDataByMessageId,
  updateHuntEvidenceArchive,
  attachHuntOverviewReference,
  attachHuntReviewReferences,
  reviewHuntSubmission,
  updateHuntRewardGrant
};
