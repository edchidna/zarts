'use strict';

const { execute, withTransaction } = require('../client');

async function getDueAarEscalations() {
  await execute({
    sql: `
      INSERT OR IGNORE INTO aar_escalations (report_id)
      SELECT id
      FROM aar_reports
      WHERE status = 'pending'
        AND submitted_at <= datetime('now', '-1 hour')
    `
  });

  const result = await execute({
    sql: `
      SELECT e.report_id, r.submitter_id, r.review_message_id,
             r.overview_message_id, r.submitted_at
      FROM aar_escalations e
      INNER JOIN aar_reports r ON r.id = e.report_id
      WHERE e.status = 'pending' AND r.status = 'pending'
      ORDER BY r.submitted_at ASC, e.report_id ASC
    `
  });
  return result.rows;
}

async function markAarEscalationSent(reportId, messageId) {
  await execute({
    sql: `
      UPDATE aar_escalations
      SET status = 'sent', message_id = ?, sent_at = CURRENT_TIMESTAMP,
          last_error = NULL
      WHERE report_id = ? AND status = 'pending'
    `,
    args: [messageId, reportId]
  });
  await execute({
    sql: `
      UPDATE aar_reports
      SET escalation_notified_at = CURRENT_TIMESTAMP
      WHERE id = ? AND escalation_notified_at IS NULL
    `,
    args: [reportId]
  });
}

async function markAarEscalationError(reportId, error) {
  await execute({
    sql: 'UPDATE aar_escalations SET last_error = ? WHERE report_id = ? AND status = ?',
    args: [String(error).slice(0, 1000), reportId, 'pending']
  });
}

async function getDueHuntEscalations() {
  await execute({
    sql: `
      INSERT OR IGNORE INTO hunt_escalations (submission_id)
      SELECT id
      FROM hunt_submissions
      WHERE status IN ('pending', 'flagged')
        AND submitted_at <= datetime('now', '-1 hour')
    `
  });

  const result = await execute({
    sql: `
      SELECT e.submission_id, h.submitter_id, h.review_message_id,
             h.challenge_key, h.submitted_at, h.status
      FROM hunt_escalations e
      INNER JOIN hunt_submissions h ON h.id = e.submission_id
      WHERE e.status = 'pending' AND h.status IN ('pending', 'flagged')
      ORDER BY h.submitted_at ASC, e.submission_id ASC
    `
  });
  return result.rows;
}

async function markHuntEscalationSent(submissionId, messageId) {
  await execute({
    sql: `
      UPDATE hunt_escalations
      SET status = 'sent', message_id = ?, sent_at = CURRENT_TIMESTAMP,
          last_error = NULL
      WHERE submission_id = ? AND status = 'pending'
    `,
    args: [messageId, submissionId]
  });
}

async function markHuntEscalationError(submissionId, error) {
  await execute({
    sql: 'UPDATE hunt_escalations SET last_error = ? WHERE submission_id = ? AND status = ?',
    args: [String(error).slice(0, 1000), submissionId, 'pending']
  });
}

async function getPendingHuntSafetyAlerts() {
  const result = await execute({
    sql: `
      SELECT a.submission_id, a.previous_submission_id, a.metadata_json,
             h.challenge_key, h.submitter_id, h.review_message_id, h.details_json AS current_details_json, h.status
      FROM hunt_safety_alerts a
      INNER JOIN hunt_submissions h ON h.id = a.submission_id
      WHERE a.status = 'pending'
      ORDER BY a.created_at ASC, a.submission_id ASC
    `
  });
  return result.rows;
}

async function markHuntSafetyAlertSent(submissionId, messageId) {
  await execute({
    sql: `
      UPDATE hunt_safety_alerts
      SET status = 'sent', message_id = ?, sent_at = CURRENT_TIMESTAMP,
          last_error = NULL
      WHERE submission_id = ? AND status = 'pending'
    `,
    args: [messageId, submissionId]
  });
}

async function markHuntSafetyAlertError(submissionId, error) {
  await execute({
    sql: 'UPDATE hunt_safety_alerts SET last_error = ? WHERE submission_id = ? AND status = ?',
    args: [String(error).slice(0, 1000), submissionId, 'pending']
  });
}

async function initializeSchedulerJob(jobKey, nextRunAt) {
  await execute({
    sql: `
      INSERT OR IGNORE INTO scheduler_jobs (job_key, next_run_at, status)
      VALUES (?, ?, 'idle')
    `,
    args: [jobKey, nextRunAt]
  });
}

async function getSchedulerJob(jobKey) {
  const result = await execute({
    sql: 'SELECT * FROM scheduler_jobs WHERE job_key = ?',
    args: [jobKey]
  });
  return result.rows[0] || null;
}

async function setSchedulerJobRunning(jobKey, nextRunAt) {
  await execute({
    sql: `
      INSERT INTO scheduler_jobs (job_key, last_started_at, next_run_at, status)
      VALUES (?, CURRENT_TIMESTAMP, ?, 'running')
      ON CONFLICT(job_key) DO UPDATE SET
        last_started_at = CURRENT_TIMESTAMP,
        next_run_at = excluded.next_run_at,
        status = 'running',
        last_error = NULL,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [jobKey, nextRunAt]
  });
}

async function setSchedulerJobCompleted(jobKey, nextRunAt) {
  await execute({
    sql: `
      UPDATE scheduler_jobs
      SET last_completed_at = CURRENT_TIMESTAMP,
          next_run_at = ?, status = 'idle',
          last_error = NULL, updated_at = CURRENT_TIMESTAMP
      WHERE job_key = ?
    `,
    args: [nextRunAt, jobKey]
  });
}

async function setSchedulerJobFailed(jobKey, error, retryAt) {
  await execute({
    sql: `
      UPDATE scheduler_jobs
      SET status = 'failed', last_error = ?,
          next_run_at = ?, updated_at = CURRENT_TIMESTAMP
      WHERE job_key = ?
    `,
    args: [String(error).slice(0, 1000), retryAt, jobKey]
  });
}


async function initializeScheduledJobs(definitions) {
  const now = new Date();
  await withTransaction(async tx => {
    for (const [jobKey, definition] of Object.entries(definitions)) {
      await tx.execute({
        sql: "INSERT OR IGNORE INTO scheduler_jobs (job_key, next_run_at, status) VALUES (?, ?, 'idle')",
        args: [jobKey, definition.initialRun(now).toISOString()]
      });
    }
  });
}

async function getDueSchedulerJobs() {
  const result = await execute({
    sql: "SELECT * FROM scheduler_jobs WHERE job_key IN ('leaderboard_weekly', 'audit_cleanup_reminder') AND (next_run_at IS NULL OR datetime(next_run_at) <= CURRENT_TIMESTAMP OR (status = 'running' AND last_started_at <= datetime('now', '-5 minutes'))) ORDER BY datetime(next_run_at) ASC"
  });
  return result.rows;
}

async function getNextScheduledWakeAt() {
  const result = await execute({
    sql: [
      "SELECT MIN(run_at) AS next_run_at FROM (",
      " SELECT CASE WHEN status = 'running' THEN COALESCE(datetime(last_started_at, '+5 minutes'), CURRENT_TIMESTAMP) ELSE datetime(next_run_at) END AS run_at",
      " FROM scheduler_jobs WHERE job_key IN ('leaderboard_weekly', 'audit_cleanup_reminder')",
      " UNION ALL",
      " SELECT CASE WHEN e.locked_until IS NOT NULL AND e.locked_until > CURRENT_TIMESTAMP THEN e.locked_until ELSE COALESCE(e.next_attempt_at, e.due_at) END AS run_at",
      " FROM pending_report_escalations e",
      " WHERE e.status = 'pending' AND (",
      "  (e.report_type = 'aar' AND EXISTS (SELECT 1 FROM aar_reports r WHERE r.id = e.report_id AND r.status = 'pending'))",
      "  OR (e.report_type = 'hunt' AND EXISTS (SELECT 1 FROM hunt_submissions h WHERE h.id = e.report_id AND h.status IN ('pending', 'flagged')))",
      " )",
      " UNION ALL",
      " SELECT CASE WHEN a.locked_until IS NOT NULL AND a.locked_until > CURRENT_TIMESTAMP THEN a.locked_until ELSE COALESCE(a.next_attempt_at, a.created_at) END AS run_at",
      " FROM hunt_safety_alerts a WHERE a.status = 'pending'",
      ")"
    ].join("\n")
  });
  return result.rows[0]?.next_run_at || null;
}

async function claimDueReportEscalations(lockToken) {
  if (!lockToken) throw new TypeError('A scheduler lock token is required.');
  return withTransaction(async tx => {
    await tx.execute({
      sql: [
        "UPDATE pending_report_escalations",
        "SET lock_token = ?, locked_until = datetime('now', '+5 minutes')",
        "WHERE status = 'pending'",
        " AND COALESCE(next_attempt_at, due_at) <= CURRENT_TIMESTAMP",
        " AND (locked_until IS NULL OR locked_until <= CURRENT_TIMESTAMP)",
        " AND (",
        "  (report_type = 'aar' AND EXISTS (SELECT 1 FROM aar_reports r WHERE r.id = report_id AND r.status = 'pending'))",
        "  OR (report_type = 'hunt' AND EXISTS (SELECT 1 FROM hunt_submissions h WHERE h.id = report_id AND h.status IN ('pending', 'flagged')))",
        " )"
      ].join("\n"),
      args: [lockToken]
    });
    const result = await tx.execute({
      sql: [
        "SELECT e.report_type, e.report_id, e.due_at, e.lock_token,",
        "       r.submitter_id, r.game_mode AS category, r.review_message_id,",
        "       r.overview_message_id, r.submitted_at, NULL AS challenge_key,",
        "       r.status AS report_status",
        "FROM pending_report_escalations e",
        "INNER JOIN aar_reports r ON e.report_type = 'aar' AND r.id = e.report_id",
        "WHERE e.lock_token = ? AND e.report_type = 'aar'",
        "UNION ALL",
        "SELECT e.report_type, e.report_id, e.due_at, e.lock_token,",
        "       h.submitter_id, h.challenge_key AS category, h.review_message_id,",
        "       NULL AS overview_message_id, h.submitted_at, h.challenge_key,",
        "       h.status AS report_status",
        "FROM pending_report_escalations e",
        "INNER JOIN hunt_submissions h ON e.report_type = 'hunt' AND h.id = e.report_id",
        "WHERE e.lock_token = ? AND e.report_type = 'hunt'",
        "ORDER BY due_at ASC, report_id ASC"
      ].join("\n"),
      args: [lockToken, lockToken]
    });
    return result.rows;
  });
}

async function markReportEscalationSent(reportType, reportId, messageId, lockToken) {
  return withTransaction(async tx => {
    const updated = await tx.execute({
      sql: "UPDATE pending_report_escalations SET status = 'sent', message_id = ?, sent_at = CURRENT_TIMESTAMP, last_error = NULL, next_attempt_at = NULL, lock_token = NULL, locked_until = NULL WHERE report_type = ? AND report_id = ? AND status = 'pending' AND lock_token = ?",
      args: [messageId, reportType, reportId, lockToken]
    });
    if (Number(updated.rowsAffected || 0) !== 1) return false;

    if (reportType === 'aar') {
      await tx.execute({
        sql: "UPDATE aar_escalations SET status = 'sent', message_id = ?, sent_at = CURRENT_TIMESTAMP, last_error = NULL WHERE report_id = ? AND status = 'pending'",
        args: [messageId, reportId]
      });
      await tx.execute({
        sql: "UPDATE aar_reports SET escalation_notified_at = CURRENT_TIMESTAMP WHERE id = ? AND escalation_notified_at IS NULL",
        args: [reportId]
      });
    } else if (reportType === 'hunt') {
      await tx.execute({
        sql: "UPDATE hunt_escalations SET status = 'sent', message_id = ?, sent_at = CURRENT_TIMESTAMP, last_error = NULL WHERE submission_id = ? AND status = 'pending'",
        args: [messageId, reportId]
      });
    }
    return true;
  });
}

async function markReportEscalationError(reportType, reportId, error, lockToken) {
  return withTransaction(async tx => {
    await tx.execute({
      sql: "UPDATE pending_report_escalations SET last_error = ?, attempt_count = attempt_count + 1, next_attempt_at = datetime('now', '+5 minutes'), lock_token = NULL, locked_until = NULL WHERE report_type = ? AND report_id = ? AND status = 'pending' AND lock_token = ?",
      args: [String(error).slice(0, 1000), reportType, reportId, lockToken]
    });
    if (reportType === 'aar') {
      await tx.execute({
        sql: "UPDATE aar_escalations SET last_error = ? WHERE report_id = ? AND status = 'pending'",
        args: [String(error).slice(0, 1000), reportId]
      });
    } else if (reportType === 'hunt') {
      await tx.execute({
        sql: "UPDATE hunt_escalations SET last_error = ? WHERE submission_id = ? AND status = 'pending'",
        args: [String(error).slice(0, 1000), reportId]
      });
    }
  });
}

async function claimDueHuntSafetyAlerts(lockToken) {
  if (!lockToken) throw new TypeError('A scheduler lock token is required.');
  return withTransaction(async tx => {
    await tx.execute({
      sql: "UPDATE hunt_safety_alerts SET lock_token = ?, locked_until = datetime('now', '+5 minutes') WHERE status = 'pending' AND COALESCE(next_attempt_at, created_at) <= CURRENT_TIMESTAMP AND (locked_until IS NULL OR locked_until <= CURRENT_TIMESTAMP)",
      args: [lockToken]
    });
    const result = await tx.execute({
      sql: "SELECT a.submission_id, a.previous_submission_id, a.metadata_json, h.challenge_key, h.submitter_id, h.review_message_id, h.details_json AS current_details_json, h.status FROM hunt_safety_alerts a INNER JOIN hunt_submissions h ON h.id = a.submission_id WHERE a.status = 'pending' AND a.lock_token = ? ORDER BY a.created_at ASC, a.submission_id ASC",
      args: [lockToken]
    });
    return result.rows;
  });
}

async function markClaimedHuntSafetyAlertSent(submissionId, messageId, lockToken) {
  const result = await execute({
    sql: "UPDATE hunt_safety_alerts SET status = 'sent', message_id = ?, sent_at = CURRENT_TIMESTAMP, last_error = NULL, next_attempt_at = NULL, lock_token = NULL, locked_until = NULL WHERE submission_id = ? AND status = 'pending' AND lock_token = ?",
    args: [messageId, submissionId, lockToken]
  });
  return Number(result.rowsAffected || 0) === 1;
}

async function markClaimedHuntSafetyAlertError(submissionId, error, lockToken) {
  await execute({
    sql: "UPDATE hunt_safety_alerts SET last_error = ?, attempt_count = attempt_count + 1, next_attempt_at = datetime('now', '+5 minutes'), lock_token = NULL, locked_until = NULL WHERE submission_id = ? AND status = 'pending' AND lock_token = ?",
    args: [String(error).slice(0, 1000), submissionId, lockToken]
  });
}

module.exports = {
  initializeScheduledJobs,
  getDueSchedulerJobs,
  getNextScheduledWakeAt,
  claimDueReportEscalations,
  markReportEscalationSent,
  markReportEscalationError,
  claimDueHuntSafetyAlerts,
  markClaimedHuntSafetyAlertSent,
  markClaimedHuntSafetyAlertError,
  getDueAarEscalations,
  markAarEscalationSent,
  markAarEscalationError,
  getDueHuntEscalations,
  markHuntEscalationSent,
  markHuntEscalationError,
  getPendingHuntSafetyAlerts,
  markHuntSafetyAlertSent,
  markHuntSafetyAlertError,
  getSchedulerJob,
  initializeSchedulerJob,
  setSchedulerJobRunning,
  setSchedulerJobCompleted,
  setSchedulerJobFailed
};
