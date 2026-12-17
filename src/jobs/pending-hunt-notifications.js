'use strict';

const { EmbedBuilder } = require('discord.js');
const {
  getDueHuntEscalations,
  markHuntEscalationSent,
  markHuntEscalationError,
  getPendingHuntSafetyAlerts,
  markHuntSafetyAlertSent,
  markHuntSafetyAlertError
} = require('../database/repositories/scheduler');
const { getHuntChallenge } = require('../features/hunts/catalogue');

function safeJson(value, fallback = {}) {
  try {
    return JSON.parse(value || '{}');
  } catch {
    return fallback;
  }
}

function buildHuntSafetyEmbed(alert, config) {
  const metadata = safeJson(alert.metadata_json);
  const challenge = getHuntChallenge(alert.challenge_key);
  const previousDetails = metadata.previousDetails || {};
  const currentDetails = safeJson(alert.current_details_json);
  const formatDetails = details => Object.entries(details)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join('\n')
    .slice(0, 900) || 'No additional challenge details recorded.';
  const matched = (metadata.matchedMemberIds || []).map(id => `<@${id}>`).join(', ') || 'Unknown';
  const previousLink = metadata.previousReviewMessageId
    ? `https://discord.com/channels/${config.discord.guildId}/${config.channels.huntReview}/${metadata.previousReviewMessageId}`
    : 'Previous review link unavailable.';
  const currentLink = alert.review_message_id
    ? `https://discord.com/channels/${config.discord.guildId}/${config.channels.huntReview}/${alert.review_message_id}`
    : 'Current review link unavailable.';

  return new EmbedBuilder()
    .setColor(0xE67E22)
    .setTitle('POTENTIAL DUPLICATE HUNT SUBMISSION')
    .setDescription(
      'Participant overlap was detected with an earlier submission. This is an automatic safety warning for officer investigation, **not an automatic rejection or finding of misconduct**.'
    )
    .addFields(
      { name: 'Challenge', value: challenge?.name || String(alert.challenge_key), inline: true },
      { name: 'Current Submission', value: `#${alert.submission_id} — <@${alert.submitter_id}>\n[Open current review](${currentLink.startsWith('https://') ? currentLink : 'https://discord.com'})`, inline: true },
      { name: 'Previous Submission', value: `#${alert.previous_submission_id}\n[Open previous review](${previousLink.startsWith('https://') ? previousLink : 'https://discord.com'})`, inline: true },
      { name: 'Matched Participants', value: matched },
      { name: 'Squad Comparison', value: metadata.sameSquad ? 'Exact same squad' : 'Partial participant overlap', inline: true },
      { name: 'Previous Completers', value: (metadata.previousCompleters || []).map(id => `<@${id}>`).join(', ') || 'Not recorded', inline: true },
      { name: 'Previous Submission Details', value: formatDetails(previousDetails) },
      { name: 'Current Submission Details', value: formatDetails(currentDetails) }
    )
    .setFooter({ text: `Zarts Hunt safety check • Submission #${alert.submission_id}` })
    .setTimestamp(new Date());
}

async function getNcoChannel(client, config) {
  const channelId = config.channels.ncoReview;
  if (!channelId) throw new Error('NCO Review channel is not configured.');
  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || !channel.isSendable()) {
    throw new Error('NCO Review channel is unavailable.');
  }
  return channel;
}

async function sendSafetyAlerts(client, config, channel, alerts) {
  let notified = 0;
  const recentMessages = await channel.messages.fetch({ limit: 100 });
  const roleMentions = [config.roles.nco, config.roles.highOfficer].filter(Boolean);
  const mentionText = roleMentions.map(roleId => `<@&${roleId}>`).join(' ');

  for (const alert of alerts) {
    const submissionId = Number(alert.submission_id);
    const marker = `[ZARTS-HUNT-SAFETY:${submissionId}]`;
    const existing = recentMessages.find(message => message.content?.includes(marker));
    if (existing) {
      await markHuntSafetyAlertSent(submissionId, existing.id);
      continue;
    }

    try {
      const message = await channel.send({
        content: [marker, mentionText].filter(Boolean).join('\n'),
        embeds: [buildHuntSafetyEmbed(alert, config)],
        allowedMentions: { roles: roleMentions, users: [] }
      });
      await markHuntSafetyAlertSent(submissionId, message.id);
      notified += 1;
    } catch (error) {
      await markHuntSafetyAlertError(submissionId, error.message);
      console.error(`Could not send Hunt safety alert for #${submissionId}:`, error);
    }
  }
  return notified;
}

async function sendPendingHuntSafetyAlerts(client, config) {
  const alerts = await getPendingHuntSafetyAlerts();
  if (alerts.length === 0) return { checked: 0, notified: 0 };
  const channel = await getNcoChannel(client, config);
  const notified = await sendSafetyAlerts(client, config, channel, alerts);
  return { checked: alerts.length, notified };
}

async function sendHuntEscalations(client, config, channel, submissions) {
  let notified = 0;
  const recentMessages = await channel.messages.fetch({ limit: 100 });
  const roleMentions = [config.roles.nco, config.roles.highOfficer].filter(Boolean);
  const mentionText = roleMentions.map(roleId => `<@&${roleId}>`).join(' ');

  for (const submission of submissions) {
    const submissionId = Number(submission.submission_id);
    const marker = `[ZARTS-HUNT-ESCALATION:${submissionId}]`;
    const existing = recentMessages.find(message => message.content?.includes(marker));
    if (existing) {
      await markHuntEscalationSent(submissionId, existing.id);
      continue;
    }
    const reviewLink = submission.review_message_id
      ? `https://discord.com/channels/${config.discord.guildId}/${config.channels.huntReview}/${submission.review_message_id}`
      : 'Review message link unavailable; locate the Hunt by its submission ID.';
    const challenge = getHuntChallenge(submission.challenge_key);
    const content = [
      marker,
      `Pending Hunt **#${submissionId}** (${challenge?.name || submission.challenge_key}) has been awaiting review for more than one hour.`,
      `Submitter: <@${submission.submitter_id}>`,
      `Status: **${String(submission.status).toUpperCase()}**`,
      `Original review: ${reviewLink}`,
      mentionText
    ].filter(Boolean).join('\n');

    try {
      const message = await channel.send({
        content,
        allowedMentions: {
          users: [String(submission.submitter_id)],
          roles: roleMentions
        }
      });
      await markHuntEscalationSent(submissionId, message.id);
      notified += 1;
    } catch (error) {
      await markHuntEscalationError(submissionId, error.message);
      console.error(`Could not escalate pending Hunt #${submissionId}:`, error);
    }
  }
  return notified;
}

async function runPendingHuntNotifications(client, config) {
  const [submissions, alerts] = await Promise.all([
    getDueHuntEscalations(),
    getPendingHuntSafetyAlerts()
  ]);
  if (submissions.length === 0 && alerts.length === 0) {
    return { escalations: { checked: 0, notified: 0 }, safetyAlerts: { checked: 0, notified: 0 } };
  }
  const channel = await getNcoChannel(client, config);
  const [escalated, safetyNotified] = await Promise.all([
    sendHuntEscalations(client, config, channel, submissions),
    sendSafetyAlerts(client, config, channel, alerts)
  ]);
  return {
    escalations: { checked: submissions.length, notified: escalated },
    safetyAlerts: { checked: alerts.length, notified: safetyNotified }
  };
}

module.exports = { runPendingHuntNotifications, sendPendingHuntSafetyAlerts, buildHuntSafetyEmbed };
