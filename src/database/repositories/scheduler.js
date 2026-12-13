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
  getSchedulerJob,
  initializeSchedulerJob,
  setSchedulerJobRunning,
  setSchedulerJobCompleted,
  setSchedulerJobFailed
};
