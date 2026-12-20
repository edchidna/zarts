'use strict';

const { Events, MessageFlags } = require('discord.js');
const {
  getAarReportByReviewMessageId,
  getAarReviewDataByMessageId,
  reviewAarReport,
  recordAarPromotionEligibility
} = require('../../database/repositories/aar');
const { recordAuditEvent } = require('../../database/repositories/audit');
const { evaluateAutomaticPromotion } = require('../../database/repositories/rank-progression');
const { syncPendingRankRoles } = require('../../features/ranks/role-sync');
const { buildAarReviewCard } = require('../review-cards');
const { resolveMemberRanksFromRoleIds } = require('../../features/ranks/ranks');
const { notifySchedulerWakeup } = require('../../jobs/scheduler-wakeup');

const processingAarReviews = new Map();

async function acquireReviewLock(messageId) {
  const previous = processingAarReviews.get(messageId);
  if (previous) await previous;

  let release;
  const lock = new Promise(resolve => { release = resolve; });
  processingAarReviews.set(messageId, lock);

  return () => {
    if (processingAarReviews.get(messageId) === lock) {
      processingAarReviews.delete(messageId);
    }
    release();
  };
}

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

    let message = null;
    let releaseLock = null;
    let decisionSaved = false;

    try {
      if (reaction.partial) reaction = await reaction.fetch();
      message = reaction.message;
      if (message?.partial) message = await message.fetch();
      if (!message?.guild || message.channelId !== config.channels.aarReview) return;

      const emoji = reaction.emoji.name;
      if (!['✅', '❌'].includes(emoji)) return;

      // Serialize reactions for one review card without removing a valid officer's
      // reaction while the first decision is being committed.
      releaseLock = await acquireReviewLock(message.id);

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

      // This lookup only maps the Discord review card to its database ID.
      // Participant validation and the pending-state check happen atomically
      // inside reviewAarReport().
      const report = await getAarReportByReviewMessageId(message.id);
      if (!report) {
        await removeReaction(reaction, user.id);
        return;
      }

      const decision = emoji === '✅' ? 'approved' : 'rejected';
      const result = await reviewAarReport({
        reportId: Number(report.id),
        reviewerId: user.id,
        decision
      });

      if (!['approved', 'rejected'].includes(result.status)) {
        if (result.status === 'self_review') {
          await removeReaction(reaction, user.id);
          await recordAuditEvent({
            eventType: 'aar_self_review_blocked',
            actorUserId: user.id,
            actorTag: user.tag,
            commandName: 'aar_review_reaction',
            details: { reportId: Number(report.id) }
          });
        } else if (result.status === 'already_reviewed') {
          await message.reactions.removeAll().catch(() => {});
        } else {
          await removeReaction(reaction, user.id);
        }
        return;
      }

      decisionSaved = true;
      notifySchedulerWakeup();

      // The decision and AAR point ledger are committed. Update the review card
      // immediately so moderators do not wait for promotion processing.
      const reviewedAt = Math.floor(Date.now() / 1000);
      const pointLines = (result.pointChanges || []).map(change =>
        `<@${change.userId}>: ${formatPoints(change.previousTotal)} → ${formatPoints(change.newTotal)} (+${formatPoints(change.awardedPoints)} AAR Points)`
      );

      let reviewData = null;
      let reviewDataLoaded = false;
      async function updateReviewCard(reviewResult) {
        if (!reviewDataLoaded) {
          reviewData = await getAarReviewDataByMessageId(message.id);
          reviewDataLoaded = true;
        }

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
      }

      function buildReviewResult({ includePromotionDetails = false, eligiblePromotions = [], promotionResults = [] } = {}) {
        const promotionText = includePromotionDetails && promotionResults.some(item =>
          item.status === 'promoted' && item.newRankKey === 'proven_warrior'
        )
          ? '\n**Rank progression:** Eligible to undertake the Veteran Trial.'
          : '';
        const eligibilityLines = includePromotionDetails
          ? eligiblePromotions.map(item =>
              `<@${item.userId}> is eligible for **Battle-Brother promotion**. **NCO or High Officer assistance is requested**.`
            )
          : [];

        return decision === 'approved'
          ? [
              `**Decision:** APPROVED`,
              `**Reviewer:** <@${user.id}>`,
              `**Reviewed:** <t:${reviewedAt}:F>`,
              pointLines.join('\n') || 'No AAR Points were awarded.',
              promotionText.trim(),
              ...eligibilityLines
            ].filter(Boolean).join('\n')
          : [
              `**Decision:** REJECTED`,
              `**Reviewer:** <@${user.id}>`,
              `**Reviewed:** <t:${reviewedAt}:F>`,
              'No AAR Points were awarded.'
            ].join('\n');
      }

      try {
        await updateReviewCard(buildReviewResult());
      } catch (editError) {
        console.error(`Could not update AAR #${report.id} review card after decision:`, editError);
      } finally {
        await message.reactions.removeAll().catch(error => {
          console.error('Could not remove final AAR review reactions:', error);
        });
      }

      // Promotion work remains automatic, but now runs after the moderator has
      // already received the approved/rejected report-card update.
      const currentMainRankKeys = {};
      if (decision === 'approved') {
        await Promise.all(result.participantIds.map(async participantId => {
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
        }));
      }

      let eligiblePromotions = [];
      if (decision === 'approved') {
        try {
          eligiblePromotions = await recordAarPromotionEligibility({
            reportId: Number(report.id),
            currentMainRankKeys,
            pointChanges: result.pointChanges
          });
        } catch (error) {
          console.error('Could not record Battle-Brother eligibility after AAR approval:', error);
        }
      }

      const promotionResults = [];
      if (decision === 'approved') {
        for (const participantId of result.participantIds) {
          try {
            const promotion = await evaluateAutomaticPromotion({
              userId: participantId,
              approvedReport: {
                ...report,
                reportId: Number(report.id),
                reviewerId: user.id,
                rankRoleIds: config.rankRoles,
                currentMainRankKey: currentMainRankKeys[participantId] || null
              }
            });
            promotionResults.push({ userId: participantId, ...promotion });
          } catch (error) {
            console.error(`Automatic promotion evaluation failed for AAR participant ${participantId}:`, error);
          }
        }

        // Only edit the card a second time when promotion information needs
        // to be added; ordinary approvals need no redundant Discord API call.
        const hasPromotionCardDetails = eligiblePromotions.length > 0 || promotionResults.some(item =>
          item.status === 'promoted' && item.newRankKey === 'proven_warrior'
        );
        if (hasPromotionCardDetails) {
          try {
            await updateReviewCard(buildReviewResult({
              includePromotionDetails: true,
              eligiblePromotions,
              promotionResults
            }));
          } catch (editError) {
            console.error(`Could not update final promotion details on AAR #${report.id} review card:`, editError);
          }
        }
      }

      // Synchronize Discord roles only after promotion records are committed.
      for (const promotion of promotionResults) {
        if (promotion.status !== 'promoted') continue;
        try {
          await syncPendingRankRoles(client, message.guild.id, promotion.userId);
        } catch (error) {
          console.error(`Could not synchronize promoted rank roles for ${promotion.userId}:`, error);
        }
      }
    } catch (error) {
      console.error('AAR review reaction could not be processed:', error);
      if (decisionSaved && message) {
        await message.reactions.removeAll().catch(() => {});
      }
    } finally {
      releaseLock?.();
    }
  });
}

module.exports = { registerAarReview };
