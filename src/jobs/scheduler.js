'use strict';

const {
  initializeScheduledJobs,
  getDueSchedulerJobs,
  getNextScheduledWakeAt,
  setSchedulerJobRunning,
  setSchedulerJobCompleted,
  setSchedulerJobFailed
} = require('../database/repositories/scheduler');
const { runPendingReportNotifications } = require('./pending-report-notifications');
const { refreshLeaderboard } = require('../features/leaderboard/refresh');
const { runAuditCleanupReminder } = require('./audit-reminder');

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const STALE_RUNNING_MS = 5 * 60 * 1000;
const DATABASE_RETRY_MS = 60 * 1000;
const MAX_TIMER_DELAY_MS = 2147483647;

function parseDatabaseTimestamp(value) {
  if (!value) return null;
  const normalized = String(value).includes('T')
    ? String(value)
    : String(value).replace(' ', 'T') + 'Z';
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

// Retained as a helper for compatibility; pending-report escalation no longer uses hourly jobs.
function nextHourlyRun(now = new Date()) {
  const next = new Date(now);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(next.getUTCHours() + 1);
  return next;
}

function nextWednesdayNoonWib(now = new Date()) {
  const local = new Date(now.getTime() + WIB_OFFSET_MS);
  const weekday = local.getUTCDay();
  let daysUntilWednesday = (3 - weekday + 7) % 7;
  const alreadyPassed = local.getUTCHours() > 12 ||
    (local.getUTCHours() === 12 && local.getUTCMinutes() >= 0);
  if (daysUntilWednesday === 0 && alreadyPassed) daysUntilWednesday = 7;

  const targetLocal = new Date(Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    local.getUTCDate() + daysUntilWednesday,
    12, 0, 0
  ));
  return new Date(targetLocal.getTime() - WIB_OFFSET_MS);
}

function firstOfCurrentMonthNoonWib(now = new Date()) {
  const local = new Date(now.getTime() + WIB_OFFSET_MS);
  const target = new Date(Date.UTC(
    local.getUTCFullYear(),
    local.getUTCMonth(),
    1,
    12, 0, 0
  ));
  return new Date(target.getTime() - WIB_OFFSET_MS);
}

function nextFirstOfMonthNoonWib(now = new Date()) {
  const local = new Date(now.getTime() + WIB_OFFSET_MS);
  const isBeforeReminder = local.getUTCDate() === 1 && local.getUTCHours() < 12;
  const target = isBeforeReminder
    ? new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, 12, 0, 0))
    : new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1, 12, 0, 0));
  return new Date(target.getTime() - WIB_OFFSET_MS);
}

function createJobDefinitions(client, config) {
  return {
    leaderboard_weekly: {
      initialRun: () => new Date(),
      nextRun: nextWednesdayNoonWib,
      run: () => refreshLeaderboard(client, config)
    },
    audit_cleanup_reminder: {
      initialRun: firstOfCurrentMonthNoonWib,
      nextRun: nextFirstOfMonthNoonWib,
      run: () => runAuditCleanupReminder(client, config)
    }
  };
}

function createScheduler(client, config) {
  const jobs = createJobDefinitions(client, config);
  let timer = null;
  let started = false;
  let stopped = false;
  let processing = false;
  let wakeRequested = false;
  let jobsInitialized = false;

  async function runScheduledJob(jobKey, definition, now) {
    try {
      await setSchedulerJobRunning(jobKey, definition.nextRun(now).toISOString());
      const result = await definition.run();
      await setSchedulerJobCompleted(
        jobKey,
        definition.nextRun(new Date()).toISOString()
      );
      console.log('Scheduled job ' + jobKey + ' completed.', result || '');
    } catch (error) {
      const retryAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      try {
        await setSchedulerJobFailed(jobKey, error.message, retryAt);
      } catch (stateError) {
        console.error('Could not persist failed state for scheduled job ' + jobKey + ':', stateError);
      }
      console.error('Scheduled job ' + jobKey + ' failed; retry scheduled:', error);
    }
  }

  async function runDueScheduledJobs() {
    const dueRows = await getDueSchedulerJobs();
    const now = new Date();
    for (const row of dueRows) {
      const definition = jobs[row.job_key];
      if (!definition) continue;
      const nextRun = parseDatabaseTimestamp(row.next_run_at);
      const lastStarted = parseDatabaseTimestamp(row.last_started_at);
      const staleRunning = row.status === 'running' &&
        lastStarted &&
        now.getTime() - lastStarted.getTime() >= STALE_RUNNING_MS;
      if (staleRunning || !nextRun || nextRun.getTime() <= now.getTime()) {
        await runScheduledJob(row.job_key, definition, now);
      }
    }
  }

  async function runCycle() {
    if (processing) {
      wakeRequested = true;
      return;
    }
    processing = true;
    if (timer) clearTimeout(timer);
    timer = null;

    let retryDelay = null;
    try {
      if (!jobsInitialized) {
        await initializeScheduledJobs(jobs);
        jobsInitialized = true;
      }
      const notificationResult = await runPendingReportNotifications(client, config);
      if (
        notificationResult.escalations.checked > 0 ||
        notificationResult.safetyAlerts.checked > 0
      ) {
        console.log('Persistent pending notifications processed:', notificationResult);
      }
      await runDueScheduledJobs();
    } catch (error) {
      retryDelay = DATABASE_RETRY_MS;
      console.error('Persistent scheduler cycle failed; retry scheduled:', error);
    }

    if (!stopped && !wakeRequested) {
      try {
        const nextAt = parseDatabaseTimestamp(await getNextScheduledWakeAt());
        const delay = retryDelay !== null
          ? retryDelay
          : nextAt
            ? Math.max(0, nextAt.getTime() - Date.now())
            : null;
        if (delay !== null) {
          timer = setTimeout(() => {
            timer = null;
            wake();
          }, Math.min(delay, MAX_TIMER_DELAY_MS));
          timer.unref?.();
        }
      } catch (error) {
        console.error('Could not calculate the next persistent scheduler deadline:', error);
        timer = setTimeout(() => {
          timer = null;
          wake();
        }, DATABASE_RETRY_MS);
        timer.unref?.();
      }
    }

    processing = false;
    if (wakeRequested && !stopped) {
      wakeRequested = false;
      wake();
    }
  }

  function wake() {
    if (!started || stopped) return;
    if (processing) {
      wakeRequested = true;
      return;
    }
    if (timer) clearTimeout(timer);
    timer = null;
    runCycle().catch(error => {
      console.error('Persistent scheduler wake failed:', error);
      if (!stopped && !timer) {
        timer = setTimeout(() => {
          timer = null;
          wake();
        }, DATABASE_RETRY_MS);
        timer.unref?.();
      }
    });
  }

  function start() {
    if (started) return;
    started = true;
    stopped = false;
    wake();
  }

  function stop() {
    stopped = true;
    started = false;
    wakeRequested = false;
    if (timer) clearTimeout(timer);
    timer = null;
  }

  return { start, stop, wake, runDueWork: runCycle };
}

module.exports = {
  createScheduler,
  nextHourlyRun,
  nextWednesdayNoonWib,
  nextFirstOfMonthNoonWib,
  firstOfCurrentMonthNoonWib,
  parseDatabaseTimestamp
};
