'use strict';

const { randomUUID } = require('node:crypto');
const {
  claimDueReportEscalations,
  markReportEscalationSent,
  markReportEscalationError,
  claimDueHuntSafetyAlerts,
  markClaimedHuntSafetyAlertSent,
  markClaimedHuntSafetyAlertError
} = require('../database/repositories/scheduler');
const { getHuntChallenge } = require('../features/hunts/catalogue');
const { buildHuntSafetyEmbed } = require('./pending-hunt-notifications');

function buildReportMarker(task) {
  const prefix = task.report_type === 'hunt' ? 'HUNT' : 'AAR';
  return '[ZARTS-' + prefix + '-ESCALATION:' + Number(task.report_id) + ']';
}

function buildReportEscalationContent(task, config, marker) {
  const reportId = Number(task.report_id);
  const roleMentions = [config.roles.nco, config.roles.highOfficer].filter(Boolean);
  const mentionText = roleMentions.map(roleId => '<@&' + roleId + '>').join(' ');
  let reportLink = 'Original report link unavailable; locate the report by its ID.';
  let description;

  if (task.report_type === 'hunt') {
    const challenge = getHuntChallenge(task.challenge_key);
    if (task.review_message_id && config.channels.huntReview) {
      reportLink = 'https://discord.com/channels/' + config.discord.guildId + '/' +
        config.channels.huntReview + '/' + task.review_message_id;
    }
    description = 'Pending Hunt **#' + reportId + '** (' +
      (challenge?.name || task.challenge_key) +
      ') has been awaiting review for more than one hour.';
    return {
      content: [
        marker,
        description,
        'Submitter: <@' + task.submitter_id + '>',
        'Status: **' + String(task.report_status).toUpperCase() + '**',
        'Original review: ' + reportLink,
        mentionText
      ].filter(Boolean).join('\n'),
      roleMentions,
      userMentions: [String(task.submitter_id)]
    };
  }

  const sourceChannelId = task.overview_message_id
    ? config.channels.reportOverview
    : config.channels.aarReview;
  const sourceMessageId = task.overview_message_id || task.review_message_id;
  if (sourceChannelId && sourceMessageId) {
    reportLink = 'https://discord.com/channels/' + config.discord.guildId + '/' +
      sourceChannelId + '/' + sourceMessageId;
  }
  description = 'Pending AAR **#' + reportId + '** (' +
    String(task.category || 'AAR').toUpperCase() +
    ') has been awaiting review for more than one hour.';
  return {
    content: [
      marker,
      description,
      'Submitter: <@' + task.submitter_id + '>',
      'Original report: ' + reportLink,
      mentionText
    ].filter(Boolean).join('\n'),
    roleMentions,
    userMentions: [String(task.submitter_id)]
  };
}

async function recordReportFailure(task, error, lockToken) {
  try {
    await markReportEscalationError(
      task.report_type,
      Number(task.report_id),
      error.message || String(error),
      lockToken
    );
  } catch (databaseError) {
    console.error('Could not persist escalation retry for report #' + task.report_id + ':', databaseError);
  }
}

async function recordSafetyFailure(alert, error, lockToken) {
  try {
    await markClaimedHuntSafetyAlertError(
      Number(alert.submission_id),
      error.message || String(error),
      lockToken
    );
  } catch (databaseError) {
    console.error('Could not persist Hunt safety-alert retry for #' + alert.submission_id + ':', databaseError);
  }
}

async function runPendingReportNotifications(client, config) {
  const lockToken = randomUUID();
  const [reports, safetyAlerts] = await Promise.all([
    claimDueReportEscalations(lockToken),
    claimDueHuntSafetyAlerts(lockToken)
  ]);

  if (reports.length === 0 && safetyAlerts.length === 0) {
    return {
      escalations: { checked: 0, notified: 0 },
      safetyAlerts: { checked: 0, notified: 0 }
    };
  }

  let channel;
  try {
    if (!config.channels.ncoReview) throw new Error('NCO Review channel is not configured.');
    channel = await client.channels.fetch(config.channels.ncoReview);
    if (!channel?.isTextBased() || !channel.isSendable()) {
      throw new Error('NCO Review channel is unavailable.');
    }
  } catch (error) {
    await Promise.all([
      ...reports.map(task => recordReportFailure(task, error, lockToken)),
      ...safetyAlerts.map(alert => recordSafetyFailure(alert, error, lockToken))
    ]);
    return {
      escalations: { checked: reports.length, notified: 0 },
      safetyAlerts: { checked: safetyAlerts.length, notified: 0 }
    };
  }

  let recentMessages;
  try {
    recentMessages = await channel.messages.fetch({ limit: 100 });
  } catch (error) {
    await Promise.all([
      ...reports.map(task => recordReportFailure(task, error, lockToken)),
      ...safetyAlerts.map(alert => recordSafetyFailure(alert, error, lockToken))
    ]);
    return {
      escalations: { checked: reports.length, notified: 0 },
      safetyAlerts: { checked: safetyAlerts.length, notified: 0 }
    };
  }

  let escalationNotified = 0;
  for (const task of reports) {
    const marker = buildReportMarker(task);
    const reportId = Number(task.report_id);
    const existing = recentMessages.find(message => message.content?.includes(marker));
    if (existing) {
      await markReportEscalationSent(task.report_type, reportId, existing.id, lockToken);
      continue;
    }

    const payload = buildReportEscalationContent(task, config, marker);
    try {
      const message = await channel.send({
        content: payload.content,
        allowedMentions: {
          users: payload.userMentions,
          roles: payload.roleMentions
        }
      });
      await markReportEscalationSent(task.report_type, reportId, message.id, lockToken);
      escalationNotified += 1;
    } catch (error) {
      await recordReportFailure(task, error, lockToken);
      console.error('Could not escalate pending ' + task.report_type + ' #' + reportId + ':', error);
    }
  }

  let safetyNotified = 0;
  for (const alert of safetyAlerts) {
    const submissionId = Number(alert.submission_id);
    const marker = '[ZARTS-HUNT-SAFETY:' + submissionId + ']';
    const existing = recentMessages.find(message => message.content?.includes(marker));
    if (existing) {
      await markClaimedHuntSafetyAlertSent(submissionId, existing.id, lockToken);
      continue;
    }

    const roleMentions = [config.roles.nco, config.roles.highOfficer].filter(Boolean);
    const mentionText = roleMentions.map(roleId => '<@&' + roleId + '>').join(' ');
    try {
      const message = await channel.send({
        content: [marker, mentionText].filter(Boolean).join('\n'),
        embeds: [buildHuntSafetyEmbed(alert, config)],
        allowedMentions: { roles: roleMentions, users: [] }
      });
      await markClaimedHuntSafetyAlertSent(submissionId, message.id, lockToken);
      safetyNotified += 1;
    } catch (error) {
      await recordSafetyFailure(alert, error, lockToken);
      console.error('Could not send Hunt safety alert for #' + submissionId + ':', error);
    }
  }

  return {
    escalations: { checked: reports.length, notified: escalationNotified },
    safetyAlerts: { checked: safetyAlerts.length, notified: safetyNotified }
  };
}

module.exports = {
  runPendingReportNotifications,
  buildReportMarker,
  buildReportEscalationContent
};
