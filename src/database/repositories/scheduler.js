'use strict';

const { execute } = require('../client');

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

module.exports = {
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
