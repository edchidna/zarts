'use strict';

const { randomUUID } = require('node:crypto');
const { execute, withTransaction } = require('../client');

const GOLDEN_MAPS = Object.freeze([
  'Inferno', 'Decapitation', 'Vox Liberatis', 'Reliquary',
  'Fall of Atreus', 'Ballistic Engine', 'Termination', 'Obelisk',
  'Exfiltration', 'Vortex', 'Reclamation', 'Disruption', 'Purgation'
]);

function uniqueIds(values, label) {
  if (!Array.isArray(values)) throw new TypeError(`${label} must be an array.`);
  const ids = values.map(String);
  if (ids.some(id => !id) || new Set(ids).size !== ids.length) {
    throw new TypeError(`${label} must contain unique member IDs.`);
  }
  return ids;
}


async function createKeshigSubmissionDraft({ userId, trialKey, completerIds }) {
  if (!userId || !['ebon_keshig', 'golden_keshig'].includes(trialKey)) {
    throw new TypeError('A valid member and Keshig Trial are required for a draft.');
  }
  const ids = uniqueIds(completerIds, 'Trial Completers');
  if (!ids.length || ids.length > 3) throw new RangeError('Select one to three Trial Completers.');
  await execute('DELETE FROM keshig_submission_drafts WHERE expires_at <= CURRENT_TIMESTAMP');
  const token = randomUUID();
  await execute({
    sql: `INSERT INTO keshig_submission_drafts
      (draft_token, user_id, trial_key, completers_json, expires_at)
      VALUES (?, ?, ?, ?, datetime('now', '+30 minutes'))`,
    args: [token, userId, trialKey, JSON.stringify(ids)]
  });
  return token;
}

async function getKeshigSubmissionDraft(token, userId) {
  const result = await execute({
    sql: `SELECT * FROM keshig_submission_drafts
      WHERE draft_token = ? AND user_id = ? AND expires_at > CURRENT_TIMESTAMP
      LIMIT 1`,
    args: [token, userId]
  });
  const row = result.rows[0];
  if (!row) return null;
  return {
    ...row,
    completerIds: JSON.parse(row.completers_json || '[]').map(String),
    brotherhoodMemberIds: JSON.parse(row.brotherhood_members_json || '[]').map(String)
  };
}

async function updateKeshigSubmissionDraftMembers(token, userId, memberIds) {
  const ids = uniqueIds(memberIds, 'Brotherhood Members');
  if (ids.length > 2) throw new RangeError('A Keshig squad can include no more than two additional Brotherhood Members.');
  const updated = await execute({
    sql: `UPDATE keshig_submission_drafts
      SET brotherhood_members_json = ?
      WHERE draft_token = ? AND user_id = ? AND expires_at > CURRENT_TIMESTAMP`,
    args: [JSON.stringify(ids), token, userId]
  });
  return Number(updated.rowsAffected || 0) === 1;
}

async function deleteKeshigSubmissionDraft(token, userId) {
  await execute({
    sql: 'DELETE FROM keshig_submission_drafts WHERE draft_token = ? AND user_id = ?',
    args: [token, userId]
  });
}

async function createKeshigSubmission(input) {
  if (!['ebon_keshig', 'golden_keshig'].includes(input?.trialKey) || !input.submitterId) {
    throw new TypeError('A valid Keshig Trial and submitter are required.');
  }
  const completerIds = uniqueIds(input.completerIds, 'Trial Completers');
  const participantIds = uniqueIds([input.submitterId, ...(input.participantIds || []).filter(id => String(id) !== String(input.submitterId))], 'Participants');
  if (!completerIds.length || completerIds.length > 3) throw new RangeError('A Keshig Trial requires one to three Trial Completers.');
  if (participantIds.length > 3) throw new RangeError('A Keshig squad cannot exceed three participants.');
  if (completerIds.some(id => !participantIds.includes(id))) {
    throw new TypeError('Every Trial Completer must also be a participant.');
  }
  const details = input.details || {};
  const mapName = input.trialKey === 'golden_keshig' ? details.mapName : '';
  if (input.trialKey === 'golden_keshig' &&
      (!GOLDEN_MAPS.includes(mapName) ||
       !['Yes', 'No'].includes(details.geneSeed) ||
       !Number.isInteger(details.armouryData) || details.armouryData < 0 || details.armouryData > 3 ||
       details.difficulty !== 'Absolute')) {
    throw new TypeError('Choose a valid Golden Keshig map, Gene Seed and Armoury Data value.');
  }
  if (input.trialKey === 'ebon_keshig' &&
      (!['Victory', 'Defeat'].includes(details.result) || !['Capture and Control', 'Seize Ground', 'Annihilation'].includes(details.gameMode))) {
    throw new TypeError('Choose a valid Ebon Keshig PvP mode and match result.');
  }
  if (!Array.isArray(input.evidence) || input.evidence.length < 1 || input.evidence.length > 6) {
    throw new RangeError('A Keshig submission requires one to six evidence files.');
  }

  return withTransaction(async tx => {
    const inserted = await tx.execute({
      sql: 'INSERT INTO keshig_submissions (trial_key, submitter_id, details_json) VALUES (?, ?, ?)',
      args: [input.trialKey, input.submitterId, JSON.stringify(details)]
    });
    const submissionId = Number(inserted.lastInsertRowid);

    for (const userId of participantIds) {
      await tx.execute({
        sql: `INSERT INTO keshig_submission_members
          (submission_id, user_id, is_participant, is_completer, is_submitter)
          VALUES (?, ?, 1, ?, ?)`,
        args: [submissionId, userId, completerIds.includes(userId) ? 1 : 0, userId === input.submitterId ? 1 : 0]
      });
    }

    for (const userId of completerIds) {
      try {
        await tx.execute({
          sql: 'INSERT INTO keshig_pending_completers (user_id, trial_key, map_name, submission_id) VALUES (?, ?, ?, ?)',
          args: [userId, input.trialKey, mapName || '', submissionId]
        });
      } catch (error) {
        if (/UNIQUE constraint failed|PRIMARY KEY constraint failed/i.test(error.message)) {
          throw new Error(`Member ${userId} already has a pending submission for this Keshig Trial${mapName ? ` map (${mapName})` : ''}.`);
        }
        throw error;
      }
    }

    for (const file of input.evidence) {
      if (!file?.fileName || !file?.fileUrl) throw new TypeError('Each evidence file requires a name and URL.');
      await tx.execute({
        sql: `INSERT INTO keshig_evidence
          (submission_id, file_name, file_url, content_type, file_size)
          VALUES (?, ?, ?, ?, ?)`,
        args: [submissionId, file.fileName, file.fileUrl, file.contentType || null, Number.isInteger(file.fileSize) ? file.fileSize : null]
      });
    }
    return submissionId;
  });
}

async function attachKeshigReviewMessage(submissionId, messageId) {
  await execute({
    sql: "UPDATE keshig_submissions SET review_message_id = ? WHERE id = ? AND status = 'pending'",
    args: [messageId, Number(submissionId)]
  });
}

async function updateKeshigEvidence(submissionId, files) {
  await withTransaction(async tx => {
    for (const file of files) {
      await tx.execute({
        sql: `UPDATE keshig_evidence
          SET attachment_id = ?, file_url = ?, content_type = ?, file_size = ?
          WHERE submission_id = ? AND file_name = ?`,
        args: [file.attachmentId || null, file.fileUrl, file.contentType || null,
          Number.isInteger(file.fileSize) ? file.fileSize : null, Number(submissionId), file.fileName]
      });
    }
  });
}


async function discardUnlinkedKeshigSubmission(submissionId) {
  await execute({
    sql: "DELETE FROM keshig_submissions WHERE id = ? AND status = 'pending' AND review_message_id IS NULL",
    args: [Number(submissionId)]
  });
}

async function getKeshigSubmissionByMessageId(messageId) {
  const result = await execute({
    sql: 'SELECT * FROM keshig_submissions WHERE review_message_id = ? LIMIT 1',
    args: [messageId]
  });
  return result.rows[0] ? { ...result.rows[0], trial_system: 'keshig' } : null;
}

async function getKeshigReviewDataByMessageId(messageId) {
  const submission = await getKeshigSubmissionByMessageId(messageId);
  if (!submission) return null;
  const [members, evidence] = await Promise.all([
    execute({
      sql: 'SELECT user_id, is_participant, is_completer, is_submitter FROM keshig_submission_members WHERE submission_id = ? ORDER BY rowid',
      args: [Number(submission.id)]
    }),
    execute({
      sql: 'SELECT attachment_id, file_name, file_url, content_type, file_size FROM keshig_evidence WHERE submission_id = ? ORDER BY id',
      args: [Number(submission.id)]
    })
  ]);
  return {
    ...submission,
    members: members.rows,
    evidence: evidence.rows.map(row => ({
      id: row.attachment_id, name: row.file_name, url: row.file_url,
      contentType: row.content_type, size: row.file_size
    }))
  };
}

async function reviewKeshigSubmission({ submissionId, reviewerId, decision }) {
  if (!Number.isInteger(Number(submissionId)) || !reviewerId ||
      !['approved', 'rejected'].includes(decision)) {
    throw new TypeError('A valid Keshig review decision is required.');
  }
  return withTransaction(async tx => {
    const found = await tx.execute({
      sql: 'SELECT * FROM keshig_submissions WHERE id = ?',
      args: [Number(submissionId)]
    });
    const submission = found.rows[0];
    if (!submission) return { status: 'not_found' };
    if (submission.status !== 'pending') return { status: 'already_reviewed' };

    const memberResult = await tx.execute({
      sql: 'SELECT user_id, is_completer FROM keshig_submission_members WHERE submission_id = ?',
      args: [Number(submissionId)]
    });
    const members = memberResult.rows.map(row => ({
      userId: String(row.user_id), isCompleter: Number(row.is_completer) === 1
    }));
    const completers = members.filter(member => member.isCompleter).map(member => member.userId);
    const details = JSON.parse(submission.details_json || '{}');
    const mapName = submission.trial_key === 'golden_keshig' ? details.mapName : null;

    const updated = await tx.execute({
      sql: "UPDATE keshig_submissions SET status = ?, reviewer_id = ?, reviewed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'",
      args: [decision, reviewerId, Number(submissionId)]
    });
    if (Number(updated.rowsAffected || 0) !== 1) return { status: 'already_reviewed' };

    const progression = [];
    if (decision === 'approved') {
      for (const userId of completers) {
        if (submission.trial_key === 'ebon_keshig' && details.result === 'Victory') {
          const award = await tx.execute({
            sql: `INSERT INTO keshig_progress_awards (submission_id, user_id, progress_type)
              VALUES (?, ?, 'ebon_victory') ON CONFLICT DO NOTHING`,
            args: [Number(submissionId), userId]
          });
          if (Number(award.rowsAffected || 0) === 1) {
            await tx.execute({
              sql: `INSERT INTO keshig_ebon_progress (user_id, victories)
                VALUES (?, 1)
                ON CONFLICT(user_id) DO UPDATE SET
                  victories = MIN(5, keshig_ebon_progress.victories + 1),
                  updated_at = CURRENT_TIMESTAMP`,
              args: [userId]
            });
          }
          const total = await tx.execute({
            sql: 'SELECT victories FROM keshig_ebon_progress WHERE user_id = ?',
            args: [userId]
          });
          progression.push({ userId, victories: Number(total.rows[0]?.victories || 0) });
        } else if (submission.trial_key === 'golden_keshig') {
          const added = await tx.execute({
            sql: `INSERT INTO keshig_golden_progress (user_id, map_name, submission_id)
              VALUES (?, ?, ?) ON CONFLICT(user_id, map_name) DO NOTHING`,
            args: [userId, mapName, Number(submissionId)]
          });
          if (Number(added.rowsAffected || 0) === 1) {
            await tx.execute({
              sql: `INSERT INTO keshig_progress_awards
                (submission_id, user_id, progress_type, map_name)
                VALUES (?, ?, 'golden_map', ?) ON CONFLICT DO NOTHING`,
              args: [Number(submissionId), userId, mapName]
            });
          }
          const completed = await tx.execute({
            sql: 'SELECT map_name FROM keshig_golden_progress WHERE user_id = ? ORDER BY map_name',
            args: [userId]
          });
          const completedMaps = completed.rows.map(row => String(row.map_name));
          completedMaps.sort((left, right) => GOLDEN_MAPS.indexOf(left) - GOLDEN_MAPS.indexOf(right));
          progression.push({
            userId,
            completedMaps,
            newlyCompleted: Number(added.rowsAffected || 0) === 1
          });
        } else if (submission.trial_key === 'ebon_keshig') {
          const total = await tx.execute({
            sql: 'SELECT victories FROM keshig_ebon_progress WHERE user_id = ?',
            args: [userId]
          });
          progression.push({ userId, victories: Number(total.rows[0]?.victories || 0), newlyAwarded: false });
        }
      }
    }
    await tx.execute({
      sql: 'DELETE FROM keshig_pending_completers WHERE submission_id = ?',
      args: [Number(submissionId)]
    });
    await tx.execute({
      sql: `INSERT INTO audit_log (event_type, actor_user_id, details_json)
        VALUES (?, ?, ?)`,
      args: [
        decision === 'approved' ? 'keshig_trial_approved' : 'keshig_trial_rejected',
        reviewerId,
        JSON.stringify({
          submissionId: Number(submissionId),
          trialSystem: 'keshig',
          trialKey: submission.trial_key,
          progression
        })
      ]
    });
    return { status: decision, trialKey: submission.trial_key, mapName, progression };
  });
}

module.exports = {
  GOLDEN_MAPS,
  createKeshigSubmissionDraft,
  getKeshigSubmissionDraft,
  updateKeshigSubmissionDraftMembers,
  deleteKeshigSubmissionDraft,
  createKeshigSubmission,
  attachKeshigReviewMessage,
  updateKeshigEvidence,
  discardUnlinkedKeshigSubmission,
  getKeshigSubmissionByMessageId,
  getKeshigReviewDataByMessageId,
  reviewKeshigSubmission
};
