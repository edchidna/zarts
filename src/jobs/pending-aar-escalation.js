'use strict';

const {
  getDueAarEscalations,
  markAarEscalationSent,
  markAarEscalationError
} = require('../database/repositories/scheduler');

async function runPendingAarEscalation(client, config) {
  const channelId = config.channels.ncoReview;
  if (!channelId) throw new Error('NCO Review channel is not configured.');

  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || !channel.isSendable()) {
    throw new Error('NCO Review channel is unavailable.');
  }

  const reports = await getDueAarEscalations();
  if (reports.length === 0) return { checked: 0, notified: 0 };

  const recentMessages = await channel.messages.fetch({ limit: 100 });
  let notified = 0;

  for (const report of reports) {
    const reportId = Number(report.report_id);
    const marker = `[ZARTS-AAR-ESCALATION:${reportId}]`;
    const existing = recentMessages.find(message => message.content.includes(marker));

    if (existing) {
      await markAarEscalationSent(reportId, existing.id);
      continue;
    }

    const sourceChannelId = report.overview_message_id
      ? config.channels.reportOverview
      : config.channels.aarReview;
    const sourceMessageId = report.overview_message_id || report.review_message_id;
    const reportLink = sourceChannelId && sourceMessageId
      ? `https://discord.com/channels/${config.discord.guildId}/${sourceChannelId}/${sourceMessageId}`
      : 'Original report link unavailable; locate the report by its ID.';

    const roleMentions = [
      config.roles.nco,
      config.roles.auxiliaryOfficer,
      config.roles.highOfficer
    ].filter(Boolean);

    const mentionText = roleMentions.map(roleId => `<@&${roleId}>`).join(' ');
    const content = [
      marker,
      `Pending AAR **#${reportId}** has been awaiting review for more than one hour.`,
      `Submitter: <@${report.submitter_id}>`,
      `Original report: ${reportLink}`,
      mentionText
    ].filter(Boolean).join('\n');

    try {
      const message = await channel.send({
        content,
        allowedMentions: {
          users: [String(report.submitter_id)],
          roles: roleMentions
        }
      });
      await markAarEscalationSent(reportId, message.id);
      notified += 1;
    } catch (error) {
      await markAarEscalationError(reportId, error.message);
      console.error(`Could not escalate pending AAR #${reportId}:`, error);
    }
  }

  return { checked: reports.length, notified };
}

module.exports = { runPendingAarEscalation };
