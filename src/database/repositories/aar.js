'use strict';

const { execute, withTransaction } = require('../client');
const { addPointLedgerEntry, getAwardablePoints } = require('./points');

function normalizeParticipants(submitterId, participantIds) {
  if (!Array.isArray(participantIds)) {
    throw new TypeError('Participant IDs must be an array.');
  }
  const unique = [...new Set([submitterId, ...participantIds].filter(Boolean))];
  if (unique.length > 3) {
    throw new RangeError('An AAR squad cannot contain more than three participants.');
  }
  return unique;
}

async function createAarReport(input) {
  if (!input?.submitterId || !input.guildId || !input.gameMode) {
    throw new TypeError('Submitter, guild and game mode are required.');
  }

  const participants = normalizeParticipants(input.submitterId, input.participantIds || []);
  const evidence = input.evidence || [];
  if (evidence.length < 1 || evidence.length > 6) {
    throw new RangeError('An AAR requires between one and six evidence files.');
  }
  if (!Number.isFinite(input.pointsPerParticipant) || input.pointsPerParticipant < 0) {
    throw new TypeError('A valid non-negative per-participant point value is required.');
  }

  return withTransaction(async tx => {
    const inserted = await tx.execute({
      sql: `
        INSERT INTO aar_reports
          (submitter_id, game_mode, operation_name, difficulty,
           details_json, points_per_participant, double_aar_applied)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      args: [
        input.submitterId,
        input.gameMode,
        input.operationName || null,
        input.difficulty || null,
        JSON.stringify(input.details || {}),
        input.pointsPerParticipant,
        input.doubleAarApplied ? 1 : 0
      ]
    });
    const reportId = Number(inserted.lastInsertRowid);

    await tx.execute({
      sql: 'INSERT INTO aar_escalations (report_id) VALUES (?)',
      args: [reportId]
    });
    await tx.execute({
      sql: "INSERT INTO pending_report_escalations (report_type, report_id, due_at) SELECT 'aar', id, datetime(submitted_at, '+1 hour') FROM aar_reports WHERE id = ?",
      args: [reportId]
    });

    for (const userId of participants) {
      await tx.execute({
        sql: `INSERT INTO aar_participants (report_id, user_id, is_submitter)
              VALUES (?, ?, ?)`,
        args: [reportId, userId, userId === input.submitterId ? 1 : 0]
      });
    }

    for (const file of evidence) {
      if (!file?.fileName || !file?.fileUrl) {
        throw new TypeError('Each evidence item requires a file name and URL.');
      }
      await tx.execute({
        sql: `
          INSERT INTO aar_evidence
            (report_id, attachment_id, file_name, file_url, content_type, file_size)
          VALUES (?, ?, ?, ?, ?, ?)
        `,
        args: [
          reportId,
          file.attachmentId || null,
          file.fileName,
          file.fileUrl,
          file.contentType || null,
          Number.isInteger(file.fileSize) ? file.fileSize : null
        ]
      });
    }

    return reportId;
  });
}

async function getAarReportByReviewMessageId(messageId) {
  const result = await execute({
    sql: 'SELECT * FROM aar_reports WHERE review_message_id = ? LIMIT 1',
    args: [messageId]
  });
  return result.rows[0] || null;
}

async function getAarReviewDataByMessageId(messageId) {
  const report = await getAarReportByReviewMessageId(messageId);
  if (!report) return null;
  const [participantsResult, evidenceResult] = await Promise.all([
    execute({
      sql: 'SELECT user_id FROM aar_participants WHERE report_id = ? ORDER BY rowid',
      args: [Number(report.id)]
    }),
    execute({
      sql: 'SELECT attachment_id, file_name, file_url, content_type, file_size FROM aar_evidence WHERE report_id = ? ORDER BY rowid',
      args: [Number(report.id)]
    })
  ]);
  return {
    ...report,
    participantIds: participantsResult.rows.map(row => String(row.user_id)),
    evidence: evidenceResult.rows.map(row => ({
      id: row.attachment_id,
      name: row.file_name,
      url: row.file_url,
      contentType: row.content_type,
      size: row.file_size
    }))
  };
}

// Keep Discord attachment IDs alongside archived URLs so review-card edits retain files.
async function updateAarEvidenceArchive(reportId, archivedFiles) {
  if (!Array.isArray(archivedFiles)) throw new TypeError('Archived evidence must be an array.');

  await withTransaction(async tx => {
    for (const file of archivedFiles) {
      await tx.execute({
        sql: `
          UPDATE aar_evidence
          SET attachment_id = ?, file_url = ?, content_type = ?, file_size = ?
          WHERE report_id = ? AND file_name = ?
        `,
        args: [
          file.attachmentId || null,
          file.fileUrl,
          file.contentType || null,
          Number.isInteger(file.fileSize) ? file.fileSize : null,
          reportId,
          file.fileName
        ]
      });
    }
  });
}

async function attachAarOverviewReference(reportId, overviewMessageId) {
  await execute({
    sql: 'UPDATE aar_reports SET overview_message_id = ? WHERE id = ?',
    args: [overviewMessageId || null, reportId]
  });
}

async function attachAarReviewReferences(reportId, { messageId, evidenceThreadId }) {
  await execute({
    sql: `
      UPDATE aar_reports
      SET review_message_id = ?, evidence_thread_id = ?
      WHERE id = ? AND status = 'pending'
    `,
    args: [messageId || null, evidenceThreadId || null, reportId]
  });
}

async function reviewAarReport({ reportId, reviewerId, decision, rejectionReason = null, currentMainRankKeys = {} }) {
  if (!Number.isInteger(Number(reportId)) || !reviewerId) {
    throw new TypeError('A valid report ID and reviewer ID are required.');
  }
  if (!['approved', 'rejected'].includes(decision)) {
    throw new TypeError('Decision must be approved or rejected.');
  }

  return withTransaction(async tx => {
    const reportResult = await tx.execute({
      sql: 'SELECT * FROM aar_reports WHERE id = ?',
      args: [Number(reportId)]
    });
    const report = reportResult.rows[0];
    if (!report) return { status: 'not_found' };
    if (report.status !== 'pending') return { status: 'already_reviewed' };

    const participantResult = await tx.execute({
      sql: 'SELECT user_id FROM aar_participants WHERE report_id = ?',
      args: [Number(reportId)]
    });
    const participantIds = participantResult.rows.map(row => String(row.user_id));
    if (participantIds.includes(reviewerId)) {
      return { status: 'self_review' };
    }

    const updated = await tx.execute({
      sql: `
        UPDATE aar_reports
        SET status = ?, reviewed_at = CURRENT_TIMESTAMP,
            reviewer_id = ?, rejection_reason = ?
        WHERE id = ? AND status = 'pending'
      `,
      args: [
        decision,
        reviewerId,
        decision === 'rejected' ? rejectionReason : null,
        Number(reportId)
      ]
    });
    if (Number(updated.rowsAffected || 0) !== 1) {
      return { status: 'already_reviewed' };
    }

    await tx.execute({
      sql: "DELETE FROM pending_report_escalations WHERE report_type = 'aar' AND report_id = ? AND status = 'pending'",
      args: [Number(reportId)]
    });
    await tx.execute({
      sql: "DELETE FROM aar_escalations WHERE report_id = ? AND status = 'pending'",
      args: [Number(reportId)]
    });

    const pointChanges = [];
    const eligiblePromotions = [];
    if (decision === 'approved') {
      for (const userId of participantIds) {
        const previousResult = await tx.execute({
          sql: 'SELECT COALESCE(SUM(points), 0) AS total FROM aar_point_ledger WHERE user_id = ?',
          args: [userId]
        });
        const previousTotal = Number(previousResult.rows[0]?.total || 0);
        const inserted = await addPointLedgerEntry(tx, {
          userId,
          sourceType: 'aar_report',
          sourceId: reportId,
          points: Number(report.points_per_participant),
          reason: `Approved AAR #${reportId}`,
          actorUserId: reviewerId
        });
        const awardedPoints = inserted ? getAwardablePoints(userId, Number(report.points_per_participant)) : 0;
        pointChanges.push({
          userId,
          previousTotal,
          calculatedPoints: Number(report.points_per_participant),
          awardedPoints,
          newTotal: previousTotal + awardedPoints
        });
        await tx.execute({
          sql: `
            INSERT OR IGNORE INTO aar_resource_awards
              (user_id, report_id, details_json)
            VALUES (?, ?, ?)
          `,
          args: [userId, Number(reportId), String(report.details_json || '{}')]
        });
      }
    }

    // Eligibility requires the member to have already reached 50 points
    // before this approved Lethal/Absolute Operations report begins.
    // Current rank is verified from Discord roles by the review event.
    if (
      decision === 'approved' &&
      report.game_mode === 'operations' &&
      ['Lethal', 'Absolute'].includes(report.difficulty)
    ) {
      for (const userId of participantIds) {
        if (currentMainRankKeys[userId] !== 'scout') continue;

        const memberResult = await tx.execute({
          sql: "SELECT user_id FROM members WHERE user_id = ? AND membership_status = 'active'",
          args: [userId]
        });
        if (memberResult.rows.length === 0) continue;

        const previousPoints = pointChanges.find(change => change.userId === userId)?.previousTotal || 0;
        if (previousPoints < 50) continue;

        // Keep the qualifying record required by the existing /promotion eligibility check,
        // but never use stored announcement history to suppress a later qualifying announcement.
        await tx.execute({
          sql: `INSERT OR IGNORE INTO promotion_eligibility
                  (user_id, rank_key, qualifying_report_id)
                VALUES (?, 'battle_brother', ?)`,
          args: [userId, Number(reportId)]
        });

        eligiblePromotions.push({
          userId,
          qualifyingReportId: Number(reportId),
          pointsBeforeReport: previousPoints
        });
      }
    }

    await tx.execute({
      sql: `
        INSERT INTO audit_log
          (event_type, actor_user_id, details_json)
        VALUES (?, ?, ?)
      `,
      args: [
        decision === 'approved' ? 'aar_approved' : 'aar_rejected',
        reviewerId,
        JSON.stringify({ reportId: Number(reportId), participantIds })
      ]
    });

    return { status: decision, participantIds, pointChanges, eligiblePromotions };
  });
}


async function recordAarPromotionEligibility({ reportId, currentMainRankKeys = {}, pointChanges = [] }) {
  if (!Number.isInteger(Number(reportId))) {
    throw new TypeError('A valid AAR report ID is required.');
  }

  return withTransaction(async tx => {
    const reportResult = await tx.execute({
      sql: 'SELECT * FROM aar_reports WHERE id = ? AND status = ?',
      args: [Number(reportId), 'approved']
    });
    const report = reportResult.rows[0];
    if (
      !report ||
      report.game_mode !== 'operations' ||
      !['Lethal', 'Absolute'].includes(report.difficulty)
    ) {
      return [];
    }

    const participantResult = await tx.execute({
      sql: 'SELECT user_id FROM aar_participants WHERE report_id = ?',
      args: [Number(reportId)]
    });
    const eligiblePromotions = [];

    for (const row of participantResult.rows) {
      const userId = String(row.user_id);
      if (currentMainRankKeys[userId] !== 'scout') continue;

      const memberResult = await tx.execute({
        sql: "SELECT user_id FROM members WHERE user_id = ? AND membership_status = 'active'",
        args: [userId]
      });
      if (memberResult.rows.length === 0) continue;

      const previousPoints = Number(
        pointChanges.find(change => String(change.userId) === userId)?.previousTotal || 0
      );
      if (previousPoints < 50) continue;

      await tx.execute({
        sql: `INSERT OR IGNORE INTO promotion_eligibility
                (user_id, rank_key, qualifying_report_id)
              VALUES (?, 'battle_brother', ?)`,
        args: [userId, Number(reportId)]
      });

      eligiblePromotions.push({
        userId,
        qualifyingReportId: Number(reportId),
        pointsBeforeReport: previousPoints
      });
    }

    return eligiblePromotions;
  });
}

module.exports = {
  createAarReport,
  getAarReportByReviewMessageId,
  getAarReviewDataByMessageId,
  updateAarEvidenceArchive,
  attachAarOverviewReference,
  attachAarReviewReferences,
  reviewAarReport,
  recordAarPromotionEligibility,
  normalizeParticipants
};
