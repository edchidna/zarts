'use strict';

const { execute, withTransaction } = require('../client');
const { addPointLedgerEntry, getAwardablePoints } = require('./points');

function uniqueIds(values, label) {
  if (!Array.isArray(values)) throw new TypeError(`${label} must be an array.`);
  return [...new Set(values.filter(value => typeof value === 'string' && value.length > 0))];
}

async function createTrialSubmission(input) {
  if (!input?.trialSystem || !input.trialKey || !input.submitterId) {
    throw new TypeError('Trial system, trial key and applicant are required.');
  }
  if (!['neophyte', 'advanced', 'officer'].includes(input.trialSystem)) {
    throw new TypeError('Invalid trial system.');
  }
  const pointsPerApplicant = Number(input.pointsPerApplicant || 0);
  if (!Number.isFinite(pointsPerApplicant) || pointsPerApplicant < 0) {
    throw new TypeError('Trial AAR Points must be a non-negative number.');
  }

  const completerIds = uniqueIds(input.completerIds || [], 'Completers');
  const participantIds = uniqueIds(
    input.trialSystem === 'neophyte'
      ? (input.participantIds || [])
      : [input.submitterId, ...(input.participantIds || [])],
    'Participants'
  );
  const evidence = input.evidence || [];

  if (input.trialSystem === 'neophyte') {
    if (!['trial_1', 'trial_2', 'trial_3'].includes(input.trialKey)) {
      throw new TypeError('Invalid Neophyte Trial selection.');
    }
    if (completerIds.length < 1 || completerIds.length > 2) {
      throw new RangeError('A Neophyte Trial submission requires one or two completers.');
    }
    const brotherhoodMemberIds = participantIds.filter(id => !completerIds.includes(id));
    if (brotherhoodMemberIds.length < 1 || brotherhoodMemberIds.length > 2) {
      throw new RangeError('A Neophyte Trial submission requires one or two Brotherhood Members.');
    }
    if (completerIds.some(id => brotherhoodMemberIds.includes(id))) {
      throw new RangeError('Trial Completers and Brotherhood Members must be different people.');
    }
  } else if (completerIds.length !== 1 || completerIds[0] !== input.submitterId) {
    throw new TypeError('Only the applicant receives Advanced/Officer Trial credit.');
  }

  if (participantIds.length > 3) {
    throw new RangeError('A Trial squad cannot exceed three participants.');
  }
  if (completerIds.some(id => !participantIds.includes(id))) {
    throw new TypeError('Every completer must also be a participant.');
  }
  if (evidence.length < 1 || evidence.length > 6) {
    throw new RangeError('A Trial requires between one and six evidence files.');
  }

  return withTransaction(async tx => {
    for (const completerId of completerIds) {
      const completed = await tx.execute({
        sql: `
          SELECT 1 FROM trial_progress
          WHERE user_id = ? AND trial_system = ? AND trial_key = ?
          LIMIT 1
        `,
        args: [completerId, input.trialSystem, input.trialKey]
      });
      if (completed.rows.length > 0) {
        throw new Error(`Member ${completerId} has already completed this Trial.`);
      }
    }

    const inserted = await tx.execute({
      sql: `
        INSERT INTO trial_submissions
          (trial_system, trial_key, submitter_id, completers_json,
           participants_json, details_json, points_per_applicant)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        input.trialSystem,
        input.trialKey,
        input.submitterId,
        JSON.stringify(completerIds),
        JSON.stringify(participantIds),
        JSON.stringify(input.details || {}),
        pointsPerApplicant
      ]
    });
    const submissionId = Number(inserted.lastInsertRowid);

    for (const userId of participantIds) {
      await tx.execute({
        sql: `
          INSERT INTO trial_submission_members
            (submission_id, user_id, is_completer, is_submitter, is_brotherhood_member)
          VALUES (?, ?, ?, ?, ?)
        `,
        args: [
          submissionId,
          userId,
          completerIds.includes(userId) ? 1 : 0,
          userId === input.submitterId ? 1 : 0,
          input.trialSystem === 'neophyte' && !completerIds.includes(userId) ? 1 : 0
        ]
      });
    }

    for (const completerId of completerIds) {
      try {
        await tx.execute({
          sql: `
            INSERT INTO trial_pending_completers
              (user_id, trial_system, trial_key, submission_id)
            VALUES (?, ?, ?, ?)
          `,
          args: [completerId, input.trialSystem, input.trialKey, submissionId]
        });
      } catch (error) {
        if (/UNIQUE constraint failed|PRIMARY KEY constraint failed/i.test(error.message)) {
          throw new Error(`Member ${completerId} already has a pending submission for this Trial.`);
        }
        throw error;
      }
    }

    for (const file of evidence) {
      if (!file?.fileName || !file?.fileUrl) {
        throw new TypeError('Each Trial evidence item requires a file name and URL.');
      }
      await tx.execute({
        sql: `
          INSERT INTO trial_evidence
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

    return submissionId;
  });
}

async function getPendingTrialSubmissionForCompleter(userId, trialSystem, trialKey) {
  const result = await execute({
    sql: `
      SELECT ts.*
      FROM trial_pending_completers tpc
      INNER JOIN trial_submissions ts ON ts.id = tpc.submission_id
      WHERE tpc.user_id = ? AND tpc.trial_system = ? AND tpc.trial_key = ?
      LIMIT 1
    `,
    args: [userId, trialSystem, trialKey]
  });
  return result.rows[0] || null;
}

async function releasePendingTrialCompleter(userId, trialSystem, trialKey, submissionId) {
  await execute({
    sql: `
      DELETE FROM trial_pending_completers
      WHERE user_id = ? AND trial_system = ? AND trial_key = ? AND submission_id = ?
    `,
    args: [userId, trialSystem, trialKey, Number(submissionId)]
  });
}

async function getTrialSubmissionByMessageId(messageId) {
  const result = await execute({
    sql: `
      SELECT ts.*,
        COALESCE((
          SELECT json_group_array(tsm.user_id)
          FROM trial_submission_members tsm
          WHERE tsm.submission_id = ts.id
            AND tsm.is_brotherhood_member = 1
        ), '[]') AS brotherhood_member_ids_json
      FROM trial_submissions ts
      WHERE ts.review_message_id = ?
      LIMIT 1
    `,
    args: [messageId]
  });
  return result.rows[0] || null;
}

async function getTrialReviewDataByMessageId(messageId) {
  const submission = await getTrialSubmissionByMessageId(messageId);
  if (!submission) return null;
  const evidenceResult = await execute({
    sql: 'SELECT attachment_id, file_name, file_url, content_type, file_size FROM trial_evidence WHERE submission_id = ? ORDER BY rowid',
    args: [Number(submission.id)]
  });
  return {
    ...submission,
    evidence: evidenceResult.rows.map(row => ({
      id: row.attachment_id,
      name: row.file_name,
      url: row.file_url,
      contentType: row.content_type,
      size: row.file_size
    }))
  };
}

async function updateTrialEvidenceArchive(submissionId, archivedFiles) {
  if (!Array.isArray(archivedFiles)) throw new TypeError('Archived Trial evidence must be an array.');

  await withTransaction(async tx => {
    for (const file of archivedFiles) {
      await tx.execute({
        sql: `
          UPDATE trial_evidence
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

async function attachTrialReviewReferences(submissionId, { messageId, evidenceThreadId }) {
  await execute({
    sql: `
      UPDATE trial_submissions
      SET review_message_id = ?, evidence_thread_id = ?
      WHERE id = ? AND status = 'pending'
    `,
    args: [messageId || null, evidenceThreadId || null, submissionId]
  });
}

async function reviewTrialSubmission({
  submissionId,
  reviewerId,
  decision,
  roleIds = {},
  approverRankName = null,
  brotherhoodMemberRoleStatuses = {},
  completerNeophyteRoleStatuses = null,
  deferNeophytePostReview = false,
  allowNeophyteSelfReview = false
}) {
  if (!Number.isInteger(Number(submissionId)) || !reviewerId) {
    throw new TypeError('A valid Trial submission ID and reviewer are required.');
  }
  if (!['approved', 'rejected'].includes(decision)) {
    throw new TypeError('Decision must be approved or rejected.');
  }

  return withTransaction(async tx => {
    const result = await tx.execute({
      sql: 'SELECT * FROM trial_submissions WHERE id = ?',
      args: [Number(submissionId)]
    });
    const submission = result.rows[0];
    if (!submission) return { status: 'not_found' };
    if (submission.status !== 'pending') return { status: 'already_reviewed' };

    const membersResult = await tx.execute({
      sql: `
        SELECT user_id, is_completer, is_submitter, is_brotherhood_member
        FROM trial_submission_members WHERE submission_id = ?
      `,
      args: [Number(submissionId)]
    });
    const members = membersResult.rows.map(row => ({
      userId: String(row.user_id),
      isCompleter: Number(row.is_completer) === 1,
      isSubmitter: Number(row.is_submitter) === 1,
      isBrotherhoodMember: Number(row.is_brotherhood_member) === 1
    }));

    const reviewerIsParticipant = members.some(member => member.userId === reviewerId);
    const isSubmitter = String(submission.submitter_id) === String(reviewerId);
    const allowedNeophyteSelfReview =
      submission.trial_system === 'neophyte' &&
      allowNeophyteSelfReview === true;
    if (
      (reviewerIsParticipant || isSubmitter) &&
      !allowedNeophyteSelfReview
    ) {
      return { status: 'self_review' };
    }

    const completers = members.filter(member => member.isCompleter);
    const brotherhoodMembers = submission.trial_system === 'neophyte'
      ? members.filter(member => member.isBrotherhoodMember)
      : [];
    if (decision === 'approved' && submission.trial_system === 'neophyte' && !deferNeophytePostReview) {
      const suppliedRoleIds = Object.keys(brotherhoodMemberRoleStatuses || {});
      for (const brother of brotherhoodMembers) {
        if (typeof brotherhoodMemberRoleStatuses[brother.userId] !== 'boolean') {
          throw new TypeError(`Current Neophyte role status is missing for Brotherhood Member ${brother.userId}.`);
        }
      }
      if (suppliedRoleIds.some(userId => !brotherhoodMembers.some(brother => brother.userId === userId))) {
        throw new TypeError('Neophyte role status was supplied for a non-Brotherhood Member.');
      }
    }

    const claimsResult = await tx.execute({
      sql: `
        SELECT user_id FROM trial_pending_completers
        WHERE submission_id = ?
      `,
      args: [Number(submissionId)]
    });
    const claimedCompleters = new Set(
      claimsResult.rows.map(row => String(row.user_id))
    );
    const unclaimedCompleters = completers
      .filter(member => !claimedCompleters.has(member.userId))
      .map(member => member.userId);

    if (decision === 'approved' && unclaimedCompleters.length > 0) {
      return {
        status: 'duplicate_pending',
        unclaimedCompleterIds: unclaimedCompleters
      };
    }

    const updated = await tx.execute({
      sql: `
        UPDATE trial_submissions
        SET status = ?, reviewed_at = CURRENT_TIMESTAMP, reviewer_id = ?
        WHERE id = ? AND status = 'pending'
      `,
      args: [decision, reviewerId, Number(submissionId)]
    });
    if (Number(updated.rowsAffected || 0) !== 1) return { status: 'already_reviewed' };

    const graduatedUserIds = [];
    let progressAdded = 0;
    let submitterProgressAdded = false;

    if (decision === 'approved') {
      for (const completer of completers) {
        const insertedProgress = await tx.execute({
          sql: `
            INSERT INTO trial_progress
              (user_id, trial_system, trial_key, submission_id)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, trial_system, trial_key) DO NOTHING
          `,
          args: [
            completer.userId,
            submission.trial_system,
            submission.trial_key,
            Number(submissionId)
          ]
        });
        const progressWasAdded = Number(insertedProgress.rowsAffected || 0) === 1;
        progressAdded += Number(progressWasAdded);
        if (progressWasAdded && completer.userId === String(submission.submitter_id)) {
          submitterProgressAdded = true;
        }

        if (submission.trial_system === 'neophyte' && !deferNeophytePostReview) {
          const progressResult = await tx.execute({
            sql: `
              SELECT COUNT(DISTINCT trial_key) AS completed
              FROM trial_progress
              WHERE user_id = ? AND trial_system = 'neophyte'
            `,
            args: [completer.userId]
          });
          const completed = Number(progressResult.rows[0]?.completed || 0);
          const hasNeophyteRole = completerNeophyteRoleStatuses === null
            ? true
            : completerNeophyteRoleStatuses[completer.userId] === true;
          if (completed >= 3 && hasNeophyteRole) {
            const memberResult = await tx.execute({
              sql: 'SELECT main_rank_key FROM members WHERE user_id = ?',
              args: [completer.userId]
            });
            if (hasNeophyteRole || (completerNeophyteRoleStatuses === null && memberResult.rows[0]?.main_rank_key === 'neophyte')) {
              await tx.execute({
                sql: `
                  UPDATE members
                  SET main_rank_key = 'scout', updated_at = CURRENT_TIMESTAMP
                  WHERE user_id = ?
                `,
                args: [completer.userId]
              });

              await tx.execute({
                sql: `
                  INSERT INTO promotion_history
                    (user_id, previous_rank_key, new_rank_key, actor_user_id, reason)
                  VALUES (?, 'neophyte', 'scout', ?, 'Graduated after all three Neophyte Trials')
                `,
                args: [completer.userId, reviewerId]
              });

              const graduationRoleActions = [
                { roleId: roleIds.scout, actionType: 'add', reason: 'Neophyte graduation' },
                { roleId: roleIds.whiteScars, actionType: 'add', reason: 'Neophyte graduation' },
                { roleId: roleIds.windspeaker, actionType: 'add', reason: 'Neophyte graduation' },
                { roleId: roleIds.neophyte, actionType: 'remove', reason: 'Neophyte graduation' }
              ].filter(action => action.roleId);

              for (const action of graduationRoleActions) {
                await tx.execute({
                  sql: `
                    INSERT INTO role_reconciliation_actions
                      (user_id, role_id, action_type, reason)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(user_id, role_id, action_type, reason) DO NOTHING
                  `,
                  args: [completer.userId, action.roleId, action.actionType, action.reason]
                });
              }

              await tx.execute({
                sql: `
                  INSERT INTO neophyte_graduations
                    (user_id, third_trial_submission_id, approving_officer_id, approving_officer_rank)
                  VALUES (?, ?, ?, ?)
                  ON CONFLICT(user_id) DO NOTHING
                `,
                args: [completer.userId, Number(submissionId), reviewerId, approverRankName]
              });

              graduatedUserIds.push(completer.userId);
            }
          }
        }
      }
    }

    let pointChange = null;
    const pointChanges = [];
    if (decision === 'approved' && submission.trial_system === 'neophyte' && !deferNeophytePostReview) {
      for (const brother of brotherhoodMembers) {
        const hasNeophyteRole = brotherhoodMemberRoleStatuses[brother.userId];
        const points = hasNeophyteRole ? 0 : 2;
        const previousResult = await tx.execute({
          sql: 'SELECT COALESCE(SUM(points), 0) AS total FROM aar_point_ledger WHERE user_id = ?',
          args: [brother.userId]
        });
        const previousTotal = Number(previousResult.rows[0]?.total || 0);
        const inserted = points > 0
          ? await addPointLedgerEntry(tx, {
              userId: brother.userId,
              sourceType: 'trial_submission',
              sourceId: submissionId,
              points,
              reason: `Approved Neophyte Trial #${submissionId} — Brotherhood Member reward`,
              actorUserId: reviewerId
            })
          : false;
        const awardedPoints = inserted ? getAwardablePoints(brother.userId, points) : 0;
        pointChanges.push({
          userId: brother.userId,
          previousTotal,
          awardedPoints,
          newTotal: previousTotal + awardedPoints,
          hasNeophyteRoleAtReview: hasNeophyteRole
        });
      }
    }

    if (decision === 'approved' && submission.trial_system !== 'neophyte' &&
        submitterProgressAdded && Number(submission.points_per_applicant) > 0) {
      const previousResult = await tx.execute({
        sql: 'SELECT COALESCE(SUM(points), 0) AS total FROM aar_point_ledger WHERE user_id = ?',
        args: [String(submission.submitter_id)]
      });
      const previousTotal = Number(previousResult.rows[0]?.total || 0);
      const inserted = await addPointLedgerEntry(tx, {
        userId: String(submission.submitter_id),
        sourceType: 'trial_submission',
        sourceId: submissionId,
        points: Number(submission.points_per_applicant),
        reason: `Approved ${submission.trial_system} Trial #${submissionId}`,
        actorUserId: reviewerId
      });
      const awardedPoints = inserted ? getAwardablePoints(String(submission.submitter_id), Number(submission.points_per_applicant)) : 0;
      pointChange = {
        userId: String(submission.submitter_id),
        previousTotal,
        awardedPoints,
        newTotal: previousTotal + awardedPoints
      };
    }

    await tx.execute({
      sql: 'DELETE FROM trial_pending_completers WHERE submission_id = ?',
      args: [Number(submissionId)]
    });

    await tx.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, details_json)
        VALUES (?, ?, ?)
      `,
      args: [
        decision === 'approved' ? 'trial_approved' : 'trial_rejected',
        reviewerId,
        JSON.stringify({
          submissionId: Number(submissionId),
          trialSystem: submission.trial_system,
          trialKey: submission.trial_key,
          progressAdded,
          pointChange,
          pointChanges,
          graduatedUserIds
        })
      ]
    });

    return {
      status: decision,
      trialSystem: submission.trial_system,
      trialKey: submission.trial_key,
      progressAdded,
      pointChange,
      pointChanges,
      graduatedUserIds
    };
  });
}


async function finalizeNeophyteTrialApproval({
  submissionId,
  reviewerId,
  roleIds = {},
  approverRankName = null,
  brotherhoodMemberRoleStatuses = {},
  completerNeophyteRoleStatuses = {}
}) {
  if (!Number.isInteger(Number(submissionId)) || !reviewerId) {
    throw new TypeError('A valid Trial submission ID and reviewer are required.');
  }

  return withTransaction(async tx => {
    const submissionResult = await tx.execute({
      sql: 'SELECT * FROM trial_submissions WHERE id = ?',
      args: [Number(submissionId)]
    });
    const submission = submissionResult.rows[0];
    if (!submission) return { status: 'not_found', graduatedUserIds: [], pointChanges: [] };
    if (submission.trial_system !== 'neophyte') {
      return { status: 'not_neophyte', graduatedUserIds: [], pointChanges: [] };
    }
    if (submission.status !== 'approved' || String(submission.reviewer_id) !== String(reviewerId)) {
      return { status: 'not_approved', graduatedUserIds: [], pointChanges: [] };
    }

    const membersResult = await tx.execute({
      sql: `
        SELECT user_id, is_completer, is_brotherhood_member
        FROM trial_submission_members
        WHERE submission_id = ?
      `,
      args: [Number(submissionId)]
    });
    const members = membersResult.rows.map(row => ({
      userId: String(row.user_id),
      isCompleter: Number(row.is_completer) === 1,
      isBrotherhoodMember: Number(row.is_brotherhood_member) === 1
    }));
    const completers = members.filter(member => member.isCompleter);
    const brotherhoodMembers = members.filter(member => member.isBrotherhoodMember);

    for (const brother of brotherhoodMembers) {
      if (!Object.hasOwn(brotherhoodMemberRoleStatuses, brother.userId) ||
          ![true, false, null].includes(brotherhoodMemberRoleStatuses[brother.userId])) {
        throw new TypeError(`Current Neophyte role status is missing for Brotherhood Member ${brother.userId}.`);
      }
    }
    for (const completer of completers) {
      if (!Object.hasOwn(completerNeophyteRoleStatuses, completer.userId) ||
          ![true, false, null].includes(completerNeophyteRoleStatuses[completer.userId])) {
        throw new TypeError(`Current Neophyte role status is missing for Trial Completer ${completer.userId}.`);
      }
    }

    const graduatedUserIds = [];
    for (const completer of completers) {
      if (completerNeophyteRoleStatuses[completer.userId] !== true) continue;

      const progressResult = await tx.execute({
        sql: `
          SELECT COUNT(DISTINCT trial_key) AS completed
          FROM trial_progress
          WHERE user_id = ? AND trial_system = 'neophyte'
        `,
        args: [completer.userId]
      });
      if (Number(progressResult.rows[0]?.completed || 0) < 3) continue;

      const graduation = await tx.execute({
        sql: `
          INSERT INTO neophyte_graduations
            (user_id, third_trial_submission_id, approving_officer_id, approving_officer_rank)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(user_id) DO NOTHING
        `,
        args: [completer.userId, Number(submissionId), reviewerId, approverRankName]
      });
      if (Number(graduation.rowsAffected || 0) !== 1) continue;

      await tx.execute({
        sql: `
          UPDATE members
          SET main_rank_key = 'scout', updated_at = CURRENT_TIMESTAMP
          WHERE user_id = ?
        `,
        args: [completer.userId]
      });
      await tx.execute({
        sql: `
          INSERT INTO promotion_history
            (user_id, previous_rank_key, new_rank_key, actor_user_id, reason)
          VALUES (?, 'neophyte', 'scout', ?, 'Graduated after all three Neophyte Trials')
        `,
        args: [completer.userId, reviewerId]
      });

      const graduationRoleActions = [
        { roleId: roleIds.scout, actionType: 'add', reason: 'Neophyte graduation' },
        { roleId: roleIds.whiteScars, actionType: 'add', reason: 'Neophyte graduation' },
        { roleId: roleIds.windspeaker, actionType: 'add', reason: 'Neophyte graduation' },
        { roleId: roleIds.neophyte, actionType: 'remove', reason: 'Neophyte graduation' }
      ].filter(action => action.roleId);

      for (const action of graduationRoleActions) {
        await tx.execute({
          sql: `
            INSERT INTO role_reconciliation_actions
              (user_id, role_id, action_type, reason)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, role_id, action_type, reason) DO NOTHING
          `,
          args: [completer.userId, action.roleId, action.actionType, action.reason]
        });
      }

      graduatedUserIds.push(completer.userId);
    }

    const pointChanges = [];
    for (const brother of brotherhoodMembers) {
      const hasNeophyteRole = brotherhoodMemberRoleStatuses[brother.userId];
      const points = hasNeophyteRole === false ? 2 : 0;
      const previousResult = await tx.execute({
        sql: 'SELECT COALESCE(SUM(points), 0) AS total FROM aar_point_ledger WHERE user_id = ?',
        args: [brother.userId]
      });
      const previousTotal = Number(previousResult.rows[0]?.total || 0);
      const inserted = points > 0
        ? await addPointLedgerEntry(tx, {
            userId: brother.userId,
            sourceType: 'trial_submission',
            sourceId: submissionId,
            points,
            reason: `Approved Neophyte Trial #${submissionId} — Brotherhood Member reward`,
            actorUserId: reviewerId
          })
        : false;
      const awardedPoints = inserted ? getAwardablePoints(brother.userId, points) : 0;
      pointChanges.push({
        userId: brother.userId,
        previousTotal,
        awardedPoints,
        newTotal: previousTotal + awardedPoints,
        hasNeophyteRoleAtReview: hasNeophyteRole
      });
    }

    const auditResult = await tx.execute({
      sql: `
        SELECT id, details_json
        FROM audit_log
        WHERE event_type = 'trial_approved'
          AND actor_user_id = ?
          AND json_extract(details_json, '$.submissionId') = ?
        ORDER BY id DESC
        LIMIT 1
      `,
      args: [reviewerId, Number(submissionId)]
    });
    if (auditResult.rows[0]) {
      let details = {};
      try {
        details = JSON.parse(auditResult.rows[0].details_json || '{}');
      } catch {
        details = {};
      }
      await tx.execute({
        sql: 'UPDATE audit_log SET details_json = ? WHERE id = ?',
        args: [
          JSON.stringify({ ...details, graduatedUserIds, pointChanges }),
          Number(auditResult.rows[0].id)
        ]
      });
    }

    return { status: 'finalized', graduatedUserIds, pointChanges };
  });
}

module.exports = {
  createTrialSubmission,
  getPendingTrialSubmissionForCompleter,
  releasePendingTrialCompleter,
  getTrialSubmissionByMessageId,
  getTrialReviewDataByMessageId,
  updateTrialEvidenceArchive,
  attachTrialReviewReferences,
  reviewTrialSubmission,
  finalizeNeophyteTrialApproval
};
