'use strict';

const { Events } = require('discord.js');
const {
  getHuntSubmissionByMessageId,
  reviewHuntSubmission
} = require('../../database/repositories/hunts');
const { recordAuditEvent } = require('../../database/repositories/audit');
const { reconcileApprovedHuntReward } = require('../../features/hunts/rewards');
const { refreshLeaderboard } = require('../../features/leaderboard/refresh');

async function removeReaction(reaction, userId) {
  try {
    await reaction.users.remove(userId);
  } catch (error) {
    console.warn('Could not remove unauthorized Hunt review reaction:', error.message);
  }
}

function formatPoints(value) {
  const points = Number(value || 0);
  return Number.isInteger(points) ? String(points) : String(Number(points.toFixed(1)));
}

function registerHuntReview(client, { config, permissionPolicy }) {
  client.on(Events.MessageReactionAdd, async (reaction, user) => {
    if (user.bot) return;

    try {
      if (reaction.partial) reaction = await reaction.fetch();
      if (reaction.message?.partial) await reaction.message.fetch();

      const message = reaction.message;
      if (!message?.guild || message.channelId !== config.channels.huntReview) return;

      const emoji = reaction.emoji.name;
      if (!['✅', '❌'].includes(emoji)) return;

      const member = await message.guild.members.fetch(user.id);
      if (!permissionPolicy.canReviewHuntSafety(member)) {
        await removeReaction(reaction, user.id);
        await recordAuditEvent({
          eventType: 'permission_denied',
          actorUserId: user.id,
          actorTag: user.tag,
          commandName: 'hunt_review_reaction',
          details: { messageId: message.id, channelId: message.channelId, emoji },
          denialReason: 'Hunt review authority required'
        });
        return;
      }

      const submission = await getHuntSubmissionByMessageId(message.id);
      if (!submission || !['pending', 'flagged'].includes(submission.status)) {
        await removeReaction(reaction, user.id);
        return;
      }

      const decision = emoji === '✅' ? 'approved' : 'rejected';
      const result = await reviewHuntSubmission({
        submissionId: Number(submission.id),
        reviewerId: user.id,
        decision
      });

      if (result.status === 'self_review') {
        await removeReaction(reaction, user.id);
        await recordAuditEvent({
          eventType: 'hunt_self_review_blocked',
          actorUserId: user.id,
          actorTag: user.tag,
          commandName: 'hunt_review_reaction',
          details: { submissionId: Number(submission.id) }
        });
        return;
      }

      if (!['approved', 'rejected'].includes(result.status)) {
        await removeReaction(reaction, user.id);
        return;
      }

      const rewardResults = [];
      if (decision === 'approved' && result.rewardRoleId) {
        for (const participant of result.participants.filter(item => item.isCompleter && item.rewardEligible)) {
          rewardResults.push(await reconcileApprovedHuntReward({
            client,
            guild: message.guild,
            config,
            submissionId: Number(submission.id),
            userId: participant.userId,
            roleId: result.rewardRoleId
          }));
        }
      }

      const conflictCount = rewardResults.filter(item => item.status === 'conflict' || item.status === 'failed').length;
      const pointsAwardedCount = result.participants.filter(item => item.pointsAwarded).length;
      const duplicatePointsCount = result.alreadyAwardedUserIds?.length || 0;
      const duplicateRewardsCount = result.alreadyRewardedUserIds?.length || 0;
      const pointLines = result.participants
        .filter(item => item.pointsAwarded && item.pointChange)
        .map(item =>
          `<@${item.userId}>: ${formatPoints(item.pointChange.previousTotal)} → ${formatPoints(item.pointChange.newTotal)}`
        );
      const pointText = pointLines.length
        ? `\n**AAR Points (old → new):**\n${pointLines.join('\n')}`
        : '';
      const safetyText = result.safetyFlag
        ? '\n**Safety flag:** This submission had a completer-overlap warning and was reviewed manually.'
        : '';
      const duplicateAwardText = duplicatePointsCount || duplicateRewardsCount
        ? `\n**Duplicate protection:** ${duplicatePointsCount} participant(s) received no repeat AAR Points; ${duplicateRewardsCount} completer(s) received no repeat reward role.`
        : '';
      const rewardText = conflictCount
        ? `\n**Reward follow-up:** ${conflictCount} role discrepancy/failure alert(s) were sent to NCO Review. No questionable role was removed automatically.`
        : '';

      await message.reply({
        content: decision === 'approved'
          ? `Hunt #${submission.id} approved by <@${user.id}>. AAR Points were awarded to ${pointsAwardedCount} eligible participant(s).${pointText}${safetyText}${duplicateAwardText}${rewardText}`
          : `Hunt #${submission.id} rejected by <@${user.id}>. No AAR Points or reward roles were awarded.${safetyText}`,
        allowedMentions: { parse: [], users: [user.id] }
      });

      if (decision === 'approved') {
        try {
          await refreshLeaderboard(client, config);
        } catch (error) {
          console.error('Could not refresh leaderboard after Hunt approval:', error);
        }
      }
    } catch (error) {
      console.error('Hunt review reaction could not be processed:', error);
    }
  });
}

module.exports = { registerHuntReview };
