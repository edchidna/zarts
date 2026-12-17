'use strict';

const { Events, MessageFlags } = require('discord.js');
const {
  getAarReportByReviewMessageId,
  getAarReviewDataByMessageId,
  reviewAarReport
} = require('../../database/repositories/aar');
const { recordAuditEvent } = require('../../database/repositories/audit');
const { evaluateAutomaticPromotion } = require('../../database/repositories/rank-progression');
const { syncPendingRankRoles } = require('../../features/ranks/role-sync');
const { refreshLeaderboard } = require('../../features/leaderboard/refresh');
const { buildAarReviewCard } = require('../review-cards');
const { resolveMemberRanksFromRoleIds } = require('../../features/ranks/ranks');
const { notifySchedulerWakeup } = require('../../jobs/scheduler-wakeup');

async function removeReaction(reaction, userId) {
  try {
    await reaction.users.remove(userId);
  } catch (error) {
    console.warn('Could not remove an unauthorized/self-review reaction:', error.message);
  }
}

function formatPoints(value) {
  const points = Number(value || 0);
  return Number.isInteger(points) ? String(points) : String(Number(points.toFixed(1)));
}

function registerAarReview(client, { config, permissionPolicy }) {
  client.on(Events.MessageReactionAdd, async (reaction, user) => {
    if (user.bot) return;

    try {
      if (reaction.partial) reaction = await reaction.fetch();
      if (reaction.message?.partial) await reaction.message.fetch();

      const message = reaction.message;
      if (!message?.guild || message.channelId !== config.channels.aarReview) return;

      const emoji = reaction.emoji.name;
      if (!['✅', '❌'].includes(emoji)) return;

      const member = await message.guild.members.fetch(user.id);
      if (!permissionPolicy.canReviewAar(member)) {
        await removeReaction(reaction, user.id);
        await recordAuditEvent({
          eventType: 'permission_denied',
          actorUserId: user.id,
          actorTag: user.tag,
          commandName: 'aar_review_reaction',
          details: { messageId: message.id, channelId: message.channelId, emoji },
          denialReason: 'AAR review authority required'
        });
        return;
      }

      const report = await getAarReportByReviewMessageId(message.id);
      if (!report || report.status !== 'pending') {
        await removeReaction(reaction, user.id);
        return;
      }

      const decision = emoji === '✅' ? 'approved' : 'rejected';
      const reviewData = await getAarReviewDataByMessageId(message.id);
      const currentMainRankKeys = {};

      if (decision === 'approved') {
        for (const participantId of reviewData?.participantIds || []) {
          try {
            const participantMember = await message.guild.members.fetch(participantId);
            currentMainRankKeys[participantId] = resolveMemberRanksFromRoleIds(
              config,
              [...participantMember.roles.cache.keys()]
            ).mainRankKey;
          } catch (memberFetchError) {
            currentMainRankKeys[participantId] = null;
            console.warn(
              `Battle-Brother eligibility skipped for member ${participantId}: Discord roles could not be verified.`,
              memberFetchError.message
            );
          }
        }
      }

      const result = await reviewAarReport({
        reportId: Number(report.id),
        reviewerId: user.id,
        decision,
        currentMainRankKeys
      });
      if (['approved', 'rejected'].includes(result.status)) notifySchedulerWakeup();

      if (result.status === 'self_review') {
        await removeReaction(reaction, user.id);
        await recordAuditEvent({
          eventType: 'aar_self_review_blocked',
          actorUserId: user.id,
          actorTag: user.tag,
          commandName: 'aar_review_reaction',
          details: { reportId: Number(report.id) }
        });
        return;
      }

      if (!['approved', 'rejected'].includes(result.status)) {
        await removeReaction(reaction, user.id);
        return;
      }

      const promotionResults = [];
      if (decision === 'approved') {
        for (const participantId of result.participantIds) {
          const currentMainRankKey = currentMainRankKeys[participantId] || null;
          const promotion = await evaluateAutomaticPromotion({
            userId: participantId,
            approvedReport: {
              ...report,
              reportId: Number(report.id),
              reviewerId: user.id,
              rankRoleIds: config.rankRoles,
              currentMainRankKey
            }
          });
          promotionResults.push(promotion);
          if (promotion.status === 'promoted') {
            await syncPendingRankRoles(client, message.guild.id, participantId);
          }
        }
      }

      const promotionText = promotionResults.some(item =>
        item.status === 'promoted' && item.newRankKey === 'proven_warrior'
      )
        ? '\n**Rank progression:** Eligible to undertake the Veteran Trial.'
        : '';
      const pointLines = (result.pointChanges || []).map(change =>
        `<@${change.userId}>: ${formatPoints(change.previousTotal)} → ${formatPoints(change.newTotal)} (+${formatPoints(change.awardedPoints)} AAR Points)`
      );
      const eligibilityLines = (result.eligiblePromotions || []).map(item =>
        `<@${item.userId}> is eligible for **Battle-Brother promotion**. **NCO or High Officer assistance is requested**.`
      );
      const reviewResult = decision === 'approved'
        ? [
            `**Decision:** APPROVED`,
            `**Reviewer:** <@${user.id}>`,
            `**Reviewed:** <t:${Math.floor(Date.now() / 1000)}:F>`,
            pointLines.join('\n') || 'No AAR Points were awarded.',
            promotionText.trim(),
            ...eligibilityLines
          ].filter(Boolean).join('\n')
        : [
            `**Decision:** REJECTED`,
            `**Reviewer:** <@${user.id}>`,
            `**Reviewed:** <t:${Math.floor(Date.now() / 1000)}:F>`,
            'No AAR Points were awarded.'
          ].join('\n');

      try {
        const evidence = reviewData?.evidence || [];
        if (
          evidence.length < 1 || evidence.length > 6 ||
          evidence.some(file => !file.id || !file.name || !file.url)
        ) {
          throw new Error(`AAR #${report.id} has incomplete archived evidence metadata.`);
        }
        const card = buildAarReviewCard({
          report: reviewData || report,
          participantIds: reviewData?.participantIds || result.participantIds,
          evidence,
          status: decision,
          reviewResult
        });
        await message.edit({
          flags: MessageFlags.IsComponentsV2,
          components: [card],
          attachments: evidence.map(file => ({ id: file.id })),
          allowedMentions: { parse: [] }
        });
        await message.reactions.removeAll().catch(() => {});
      } catch (editError) {
        console.error(`Could not update AAR #${report.id} review card after decision:`, editError);
      }

      if (decision === 'approved') {
        try {
          await refreshLeaderboard(client, config);
        } catch (error) {
          console.error('Could not refresh leaderboard after AAR approval:', error);
        }
      }
    } catch (error) {
      console.error('AAR review reaction could not be processed:', error);
    }
  });
}

module.exports = { registerAarReview };
