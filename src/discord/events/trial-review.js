'use strict';

const { Events } = require('discord.js');
const {
  getTrialSubmissionByMessageId,
  reviewTrialSubmission
} = require('../../database/repositories/trials');
const { recordAuditEvent } = require('../../database/repositories/audit');
const { syncPendingRoleActions } = require('../../features/ranks/role-actions');
const { publishPendingGraduationDecrees } = require('../../features/neophyte-trials/decree');
const { getSignerRank } = require('../../features/promotions/discord');

function formatPoints(value) {
  const points = Number(value || 0);
  return Number.isInteger(points) ? String(points) : String(Number(points.toFixed(1)));
}

function getReviewChannelId(config, trialSystem) {
  return trialSystem === 'neophyte'
    ? config.channels.neophyteTrialReview
    : config.channels.advancedTrialReview;
}

function canReviewSubmission(policy, member, submission) {
  if (submission.trial_system === 'neophyte') {
    return policy.canReviewNeophyteTrial(member);
  }
  if (submission.trial_system === 'officer' || submission.trial_key === 'veteran') {
    return policy.canReviewBattleLineTrial(member);
  }
  if (
    submission.trial_key.startsWith('bladeguard_') ||
    submission.trial_key.startsWith('sternguard_')
  ) {
    return policy.canReviewVeteranEliteTrial(member);
  }
  return false;
}

function registerTrialReview(client, { config, permissionPolicy }) {
  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isButton()) return;

    const match = interaction.customId.match(/^zarts_trial_(approve|reject)_(\d+)$/);
    if (!match) return;

    try {
      const submission = await getTrialSubmissionByMessageId(interaction.message.id);
      if (!submission || Number(submission.id) !== Number(match[2])) {
        await interaction.reply({
          content: 'This Trial review is no longer available.',
          ephemeral: true
        });
        return;
      }

      const expectedChannelId = getReviewChannelId(config, submission.trial_system);
      if (!expectedChannelId || interaction.channelId !== expectedChannelId) {
        await interaction.reply({
          content: 'This Trial must be reviewed in its configured review channel.',
          ephemeral: true
        });
        return;
      }

      const member = await interaction.guild.members.fetch(interaction.user.id);
      if (!canReviewSubmission(permissionPolicy, member, submission)) {
        await recordAuditEvent({
          eventType: 'permission_denied',
          actorUserId: interaction.user.id,
          actorTag: interaction.user.tag,
          commandName: 'trial_review_button',
          details: { submissionId: Number(submission.id), decision: match[1] },
          denialReason: 'Trial-specific review authority required'
        });
        await interaction.reply({
          content: 'You do not have permission to use this command.',
          ephemeral: true
        });
        return;
      }

      await interaction.deferUpdate();
      const decision = match[1] === 'approve' ? 'approved' : 'rejected';
      const brotherhoodMemberRoleStatuses = {};
      if (decision === 'approved' && submission.trial_system === 'neophyte') {
        const completerIds = JSON.parse(submission.completers_json || '[]').map(String);
        const participantIds = JSON.parse(submission.participants_json || '[]').map(String);
        const brotherhoodMemberIds = participantIds.filter(userId => !completerIds.includes(userId));
        for (const userId of brotherhoodMemberIds) {
          const brotherhoodMember = await interaction.guild.members.fetch(userId);
          brotherhoodMemberRoleStatuses[userId] = Boolean(
            config.rankRoles.neophyte &&
            brotherhoodMember.roles.cache.has(config.rankRoles.neophyte)
          );
        }
      }

      const result = await reviewTrialSubmission({
        submissionId: Number(submission.id),
        reviewerId: interaction.user.id,
        decision,
        roleIds: config.rankRoles,
        approverRankName: getSignerRank(member, config),
        brotherhoodMemberRoleStatuses
      });

      if (result.status === 'self_review') {
        await interaction.followUp({
          content: 'You cannot review this Trial submission.',
          ephemeral: true
        });
        return;
      }
      if (!['approved', 'rejected'].includes(result.status)) {
        await interaction.followUp({
          content: 'This Trial submission has already been reviewed or is unavailable.',
          ephemeral: true
        });
        return;
      }

      await interaction.message.edit({ components: [] });
      if (
        decision === 'approved' &&
        (Number(submission.points_per_applicant) > 0 || (result.pointChanges || []).some(change => change.awardedPoints > 0))
      ) {
        try {
          await refreshLeaderboard(interaction.client, config);
        } catch (error) {
          console.error('Leaderboard refresh after Trial approval failed:', error);
        }
      }
      if (result.graduatedUserIds?.length) {
        for (const userId of result.graduatedUserIds) {
          await syncPendingRoleActions(client, interaction.guildId, userId);
        }
        await publishPendingGraduationDecrees(client, config);
      }

      const pointLines = [
        ...(result.pointChange
          ? [`<@${result.pointChange.userId}>: ${formatPoints(result.pointChange.previousTotal)} → ${formatPoints(result.pointChange.newTotal)} AAR Points`]
          : []),
        ...(result.pointChanges || []).map(change =>
          `<@${change.userId}>: ${formatPoints(change.previousTotal)} → ${formatPoints(change.newTotal)} Saga Points`
        )
      ];
      const pointText = pointLines.length
        ? `\nPoints awarded (old → new):\n${pointLines.join('\n')}`
        : '';

      await interaction.followUp({
        content: decision === 'approved'
          ? `Trial submission #${submission.id} approved. Progress has been recorded.${pointText}`
          : `Trial submission #${submission.id} rejected. No Trial progress was recorded.`,
        ephemeral: true
      });
    } catch (error) {
      console.error('Trial review action failed:', error);
      if (interaction.deferred || interaction.replied) {
        await interaction.followUp({
          content: 'The Trial review could not be completed. Please try again.',
          ephemeral: true
        }).catch(() => {});
      } else {
        await interaction.reply({
          content: 'The Trial review could not be completed. Please try again.',
          ephemeral: true
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerTrialReview };
