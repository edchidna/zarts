'use strict';

const { Events } = require('discord.js');
const {
  getAarReportByReviewMessageId,
  reviewAarReport
} = require('../../database/repositories/aar');
const { recordAuditEvent } = require('../../database/repositories/audit');
const { evaluateAutomaticPromotion } = require('../../database/repositories/rank-progression');
const { syncPendingRankRoles } = require('../../features/ranks/role-sync');
const { refreshLeaderboard } = require('../../features/leaderboard/refresh');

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
      const result = await reviewAarReport({
        reportId: Number(report.id),
        reviewerId: user.id,
        decision
      });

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
          const promotion = await evaluateAutomaticPromotion({
            userId: participantId,
            approvedReport: {
              ...report,
              reportId: Number(report.id),
              reviewerId: user.id,
              rankRoleIds: config.rankRoles
            }
          });
          promotionResults.push(promotion);
          if (promotion.status === 'promoted') {
            await syncPendingRankRoles(client, message.guild.id, participantId);
          }
        }
      }

      const promotionText = promotionResults.some(item => item.status === 'promoted')
        ? '\n**Rank progression:** An automatic Chapter rank progression was recorded.'
        : '';
      const pointLines = (result.pointChanges || []).map(change =>
        `<@${change.userId}>: ${formatPoints(change.previousTotal)} → ${formatPoints(change.newTotal)}`
      ).join('\n');

      const receipt = decision === 'approved'
        ? `AAR #${report.id} approved by <@${user.id}>.\n**AAR Points (old → new):**\n${pointLines}${promotionText}`
        : `AAR #${report.id} rejected by <@${user.id}>. No AAR Points were awarded.`;

      await message.reply({
        content: receipt,
        allowedMentions: { parse: [], users: [user.id] }
      });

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
