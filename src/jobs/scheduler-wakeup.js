'use strict';

let schedulerWakeup = null;

function setSchedulerWakeup(callback) {
  schedulerWakeup = typeof callback === 'function' ? callback : null;
}

function notifySchedulerWakeup() {
  if (!schedulerWakeup) return;
  try {
    schedulerWakeup();
  } catch (error) {
    console.error('Could not wake the persistent scheduler:', error);
  }
}

module.exports = { setSchedulerWakeup, notifySchedulerWakeup };
