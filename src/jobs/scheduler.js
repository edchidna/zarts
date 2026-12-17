'use strict';

const {
  getSchedulerJob,
  initializeSchedulerJob,
  setSchedulerJobRunning,
  setSchedulerJobCompleted,
  setSchedulerJobFailed
} = require('../database/repositories/scheduler');
const { runPendingAarEscalation } = require('./pending-aar-escalation');
const { runPendingHuntNotifications } = require('./pending-hunt-notifications');
const { refreshLeaderboard } = require('../features/leaderboard/refresh');
const { runAuditCleanupReminder } = require('./audit-reminder');

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const POLL_INTERVAL_MS = 60 * 1000;
const STALE_RUNNING_MS = 5 * 60 * 1000;

function parseDatabaseTimestamp(value) {
  if (!value) return null;
  const normalized = String(value).includes('T')
    ? String(value)
    : `${String(value).replace(' ', 'T')}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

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
  const isBeforeReminder = local.getUTCDate() === 1 &&
    (local.getUTCHours() < 12);
  const target = isBeforeReminder
    ? new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1, 12, 0, 0))
    : new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + 1, 1, 12, 0, 0));
  return new Date(target.getTime() - WIB_OFFSET_MS);
}

function createJobDefinitions(client, config) {
  return {
    pending_aar_escalation: {
      initialRun: () => new Date(),
      nextRun: nextHourlyRun,
      run: () => runPendingAarEscalation(client, config)
    },
    pending_hunt_notifications: {
      initialRun: () => new Date(),
      nextRun: nextHourlyRun,
      run: () => runPendingHuntNotifications(client, config)
    },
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
  const running = new Set();
  let interval = null;

  async function runJob(jobKey, definition, now) {
    if (running.has(jobKey)) return;
    running.add(jobKey);

    try {
      const scheduledNextRun = definition.nextRun(now).toISOString();
      await setSchedulerJobRunning(jobKey, scheduledNextRun);
      const result = await definition.run();
      await setSchedulerJobCompleted(
        jobKey,
        definition.nextRun(new Date()).toISOString()
      );
      console.log(`Scheduled job ${jobKey} completed.`, result || '');
    } catch (error) {
      const retryAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      try {
        await setSchedulerJobFailed(jobKey, error.message, retryAt);
      } catch (stateError) {
        console.error(`Could not persist failed state for scheduled job ${jobKey}:`, stateError);
      }
      console.error(`Scheduled job ${jobKey} failed; retry scheduled:`, error);
    } finally {
      running.delete(jobKey);
    }
  }

  async function runDueJobs() {
    const now = new Date();

    for (const [jobKey, definition] of Object.entries(jobs)) {
      try {
        let state = await getSchedulerJob(jobKey);

        if (!state) {
          const initialRun = definition.initialRun(now);
          await initializeSchedulerJob(jobKey, initialRun.toISOString());
          state = await getSchedulerJob(jobKey);
        }

        const nextRun = parseDatabaseTimestamp(state?.next_run_at);
        const lastStarted = parseDatabaseTimestamp(state?.last_started_at);
        const staleRunning = state?.status === 'running' &&
          lastStarted &&
          now.getTime() - lastStarted.getTime() >= STALE_RUNNING_MS;

        if (staleRunning || !nextRun || nextRun.getTime() <= now.getTime()) {
          await runJob(jobKey, definition, now);
        }
      } catch (error) {
        console.error(`Could not evaluate scheduled job ${jobKey}:`, error);
      }
    }
  }

  function start() {
    if (interval) return;
    runDueJobs().catch(error => console.error('Initial scheduler pass failed:', error));
    interval = setInterval(() => {
      runDueJobs().catch(error => console.error('Scheduler pass failed:', error));
    }, POLL_INTERVAL_MS);
    interval.unref?.();
  }

  function stop() {
    if (interval) clearInterval(interval);
    interval = null;
  }

  return { start, stop, runDueJobs };
}

module.exports = {
  createScheduler,
  nextHourlyRun,
  nextWednesdayNoonWib,
  nextFirstOfMonthNoonWib,
  firstOfCurrentMonthNoonWib,
  parseDatabaseTimestamp
};
