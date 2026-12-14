'use strict';

const { Events, MessageFlags } = require('discord.js');
const {
  getHuntSubmissionByMessageId,
  getHuntReviewDataByMessageId,
  reviewHuntSubmission
} = require('../../database/repositories/hunts');
const { recordAuditEvent } = require('../../database/repositories/audit');
const { reconcileApprovedHuntReward } = require('../../features/hunts/rewards');
const { getHuntChallenge } = require('../../features/hunts/catalogue');
const { buildHuntReviewCard } = require('../review-cards');
const { restoreReviewEvidenceAttachmentIds } = require('../review-evidence');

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
          `<@${item.userId}>: ${formatPoints(item.pointChange.previousTotal)} → ${formatPoints(item.pointChange.newTotal)} (+${formatPoints(item.pointChange.awardedPoints)} AAR Points)`
        );
      const reviewResult = [
        `**Decision:** ${decision.toUpperCase()}`,
        `**Reviewer:** <@${user.id}>`,
        `**Reviewed:** <t:${Math.floor(Date.now() / 1000)}:F>`,
        ...(decision === 'approved'
          ? [
              `**AAR Points Awarded to ${pointsAwardedCount} eligible participant(s)**`,
              pointLines.join('\n') || 'No AAR Points were awarded.',
              result.safetyFlag ? '**Safety flag:** Completer overlap was reviewed manually.' : '',
              duplicatePointsCount || duplicateRewardsCount
                ? `**Duplicate protection:** ${duplicatePointsCount} participant(s) received no repeat AAR Points; ${duplicateRewardsCount} completer(s) received no repeat reward role.`
                : '',
              conflictCount
                ? `**Reward follow-up:** ${conflictCount} role discrepancy/failure alert(s) were sent to NCO Review.`
                : ''
            ]
          : [
              'No AAR Points or reward roles were awarded.',
              result.safetyFlag ? '**Safety flag:** Completer overlap was reviewed manually.' : ''
            ])
      ].filter(Boolean).join('\n');

      try {
        const reviewData = await getHuntReviewDataByMessageId(message.id);
        const attachedEvidence = [...message.attachments.values()].map(file => ({
          id: file.id,
          name: file.name,
          url: file.url
        }));
        const storedEvidence = restoreReviewEvidenceAttachmentIds(message, reviewData?.evidence || []);
        const attachmentsMatch = attachedEvidence.length === storedEvidence.length &&
          attachedEvidence.every((file, index) => file.name === storedEvidence[index].name);
        const evidence = attachmentsMatch ? attachedEvidence : (storedEvidence.length ? storedEvidence : attachedEvidence);
        const card = buildHuntReviewCard({
          submission: reviewData || submission,
          challenge: getHuntChallenge(submission.challenge_key),
          participantIds: reviewData?.participantIds || [],
          completerIds: reviewData?.completerIds || [],
          evidence,
          status: decision,
          reviewResult
        });
        await message.edit({
          flags: MessageFlags.IsComponentsV2,
          components: [card],
          // Preserve the original evidence attachments when the final card is edited.
          attachments: evidence.filter(file => file.id).map(file => ({ id: file.id })),
          allowedMentions: { parse: [] }
        });
        await message.reactions.removeAll().catch(() => {});
      } catch (editError) {
        console.error(`Could not update Hunt #${submission.id} review card after decision:`, editError);
      }
    } catch (error) {
      console.error('Hunt review reaction could not be processed:', error);
    }
  });
}

module.exports = { registerHuntReview };
