'use strict';

const { Events, MessageFlags } = require('discord.js');
const {
  getTrialSubmissionByMessageId,
  getTrialReviewDataByMessageId,
  reviewTrialSubmission
} = require('../../database/repositories/trials');
const { recordAuditEvent } = require('../../database/repositories/audit');
const { syncPendingRoleActions } = require('../../features/ranks/role-actions');
const { publishPendingGraduationDecrees } = require('../../features/neophyte-trials/decree');
const { getSignerRank } = require('../../features/promotions/discord');
const { updatePromotionNickname } = require('../../features/promotions/nickname');
const { getTrialKeys } = require('../../features/trials/eligibility');
const { buildTrialReviewCard, formatPoints } = require('../review-cards');
const { refreshLeaderboard } = require('../../features/leaderboard/refresh');

const processingTrialReviews = new Set();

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

function parseIds(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function registerTrialReview(client, { config, permissionPolicy }) {
  client.on(Events.MessageReactionAdd, async (reaction, user) => {
    if (user.bot) return;

    let resolvedReaction = reaction;
    let message;
    let lockAcquired = false;

    try {
      if (resolvedReaction.partial) resolvedReaction = await resolvedReaction.fetch();
      message = resolvedReaction.message;
      if (message?.partial) message = await message.fetch();

      if (!message?.guild || message.author?.id !== client.user.id) return;
      const emoji = resolvedReaction.emoji.name;
      if (!['✅', '❌'].includes(emoji)) return;

      const submission = await getTrialSubmissionByMessageId(message.id);
      if (!submission) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
        return;
      }

      const expectedChannelId = getReviewChannelId(config, submission.trial_system);
      if (!expectedChannelId || message.channelId !== expectedChannelId) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
        return;
      }

      if (processingTrialReviews.has(message.id)) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
        return;
      }
      processingTrialReviews.add(message.id);
      lockAcquired = true;

      const reviewer = await message.guild.members.fetch(user.id);
      if (!canReviewSubmission(permissionPolicy, reviewer, submission)) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
        await recordAuditEvent({
          eventType: 'permission_denied',
          actorUserId: user.id,
          actorTag: user.tag,
          commandName: 'trial_review_reaction',
          details: { submissionId: Number(submission.id), decision: emoji },
          denialReason: 'Trial-specific review authority required'
        });
        return;
      }

      const decision = emoji === '✅' ? 'approved' : 'rejected';
      const brotherhoodMemberIds = parseIds(submission.brotherhood_member_ids_json);
      const completerIdsForReview = parseIds(submission.completers_json);
      const brotherhoodMemberRoleStatuses = {};
      const completerNeophyteRoleStatuses = {};

      if (decision === 'approved' && submission.trial_system === 'neophyte') {
        for (const userId of completerIdsForReview) {
          const completer = await message.guild.members.fetch(userId);
          completerNeophyteRoleStatuses[userId] = Boolean(
            config.rankRoles.neophyte &&
            completer.roles.cache.has(config.rankRoles.neophyte)
          );
        }
        for (const userId of brotherhoodMemberIds) {
          const brotherhoodMember = await message.guild.members.fetch(userId);
          brotherhoodMemberRoleStatuses[userId] = Boolean(
            config.rankRoles.neophyte &&
            brotherhoodMember.roles.cache.has(config.rankRoles.neophyte)
          );
        }
      }

      const result = await reviewTrialSubmission({
        submissionId: Number(submission.id),
        reviewerId: user.id,
        decision,
        roleIds: config.rankRoles,
        approverRankName: getSignerRank(reviewer, config),
        brotherhoodMemberRoleStatuses,
        completerNeophyteRoleStatuses:
          decision === 'approved' && submission.trial_system === 'neophyte'
            ? completerNeophyteRoleStatuses
            : null
      });

      if (result.status === 'self_review') {
        await resolvedReaction.users.remove(user.id).catch(() => {});
        await recordAuditEvent({
          eventType: 'trial_self_review_blocked',
          actorUserId: user.id,
          actorTag: user.tag,
          commandName: 'trial_review_reaction',
          details: { submissionId: Number(submission.id), decision }
        });
        return;
      }

      if (!['approved', 'rejected'].includes(result.status)) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
        return;
      }

      if (
        decision === 'approved' &&
        (Number(submission.points_per_applicant) > 0 ||
          (result.pointChanges || []).some(change => change.awardedPoints > 0))
      ) {
        try {
          await refreshLeaderboard(client, config);
        } catch (error) {
          console.error('Leaderboard refresh after Trial approval failed:', error);
        }
      }

      const graduationNicknameStatuses = {};
      if (result.graduatedUserIds?.length) {
        for (const userId of result.graduatedUserIds) {
          try {
            await syncPendingRoleActions(client, message.guild.id, userId);

            // Only apply the Scout nickname after Discord confirms the complete
            // graduation role state, including removal of the Neophyte role.
            const graduatedMember = await message.guild.members.fetch({
              user: userId,
              force: true
            });
            const graduationRolesVerified =
              Boolean(config.rankRoles.scout && graduatedMember.roles.cache.has(config.rankRoles.scout)) &&
              Boolean(config.rankRoles.whiteScars && graduatedMember.roles.cache.has(config.rankRoles.whiteScars)) &&
              Boolean(config.rankRoles.windspeaker && graduatedMember.roles.cache.has(config.rankRoles.windspeaker)) &&
              !graduatedMember.roles.cache.has(config.rankRoles.neophyte);

            if (!graduationRolesVerified) {
              graduationNicknameStatuses[userId] = 'roles_unverified';
              console.warn(
                `Neophyte graduation completed for ${userId}, but the final Discord role state was not verified; nickname update skipped.`
              );
              continue;
            }

            try {
              graduationNicknameStatuses[userId] = await updatePromotionNickname(
                graduatedMember,
                config
              );
              if (graduationNicknameStatuses[userId].status === 'failed') {
                console.error(
                  `Neophyte graduation succeeded for ${userId}, but the Scout nickname could not be updated:`,
                  graduationNicknameStatuses[userId].error
                );
              }
            } catch (error) {
              graduationNicknameStatuses[userId] = { status: 'failed', error };
              console.error(
                `Neophyte graduation succeeded for ${userId}, but the Scout nickname update failed:`,
                error
              );
            }
          } catch (error) {
            graduationNicknameStatuses[userId] = 'roles_unverified';
            console.error(
              `Could not verify graduation roles for ${userId}; nickname update skipped:`,
              error
            );
          }
        }
        await publishPendingGraduationDecrees(client, config);
      }

      const completerIds = parseIds(submission.completers_json);
      const participantIds = parseIds(submission.participants_json);
      const completerProgress = {};
      if (submission.trial_system === 'neophyte') {
        for (const userId of completerIds) {
          completerProgress[userId] = (await getTrialKeys(userId, 'neophyte')).size;
        }
      }

      const resultSections = [
        `**Decision:** ${decision.toUpperCase()}`,
        `**Reviewer:** <@${user.id}>`,
        `**Reviewed:** <t:${Math.floor(Date.now() / 1000)}:F>`
      ];

      if (decision === 'approved') {
        if (submission.trial_system === 'neophyte') {
          const progressionLines = completerIds.map(userId => {
            const graduated = (result.graduatedUserIds || []).includes(userId);
            const nicknameStatus = graduationNicknameStatuses[userId];
            const nicknameNote = !graduated
              ? ''
              : nicknameStatus?.status === 'updated'
                ? ' • **Scout nickname updated**'
                : nicknameStatus?.status === 'unchanged'
                  ? ' • **Scout nickname already correct**'
                  : nicknameStatus?.status === 'roles_unverified'
                    ? ' • Scout nickname pending role verification'
                    : nicknameStatus
                      ? ' • Scout nickname could not be updated; check bot logs'
                      : '';
            return `<@${userId}>: **${completerProgress[userId]}/3 Trials completed**${graduated ? ' • **GRADUATED**' : ''}${nicknameNote}`;
          });
          resultSections.push(
            `**Trial Progression Awarded**\n${progressionLines.join('\n')}`
          );

          const rewardLines = (result.pointChanges || []).map(change =>
            `<@${change.userId}>: ${formatPoints(change.previousTotal)} → ${formatPoints(change.newTotal)} (+${formatPoints(change.awardedPoints)} Saga Points)${change.hasNeophyteRoleAtReview ? ' — still holds Neophyte role; no reward' : ''}`
          );
          if (rewardLines.length) {
            resultSections.push(`**Brotherhood Member Rewards**\n${rewardLines.join('\n')}`);
          }
        } else {
          resultSections.push('**Trial Progression:** Approved Trial credit recorded for the applicant.');
          if (result.pointChange) {
            const change = result.pointChange;
            resultSections.push(
              `**AAR Points Awarded**\n<@${change.userId}>: ${formatPoints(change.previousTotal)} → ${formatPoints(change.newTotal)} (+${formatPoints(change.awardedPoints)} AAR Points)`
            );
          }
        }
      } else {
        resultSections.push('No Trial progression or points were awarded.');
      }

      const reviewData = await getTrialReviewDataByMessageId(message.id);
      const evidence = reviewData?.evidence || [];
      if (
        evidence.length < 1 || evidence.length > 6 ||
        evidence.some(file => !file.id || !file.name || !file.url)
      ) {
        throw new Error(`Trial #${submission.id} has incomplete archived evidence metadata.`);
      }
      const card = buildTrialReviewCard({
        submission,
        completerIds,
        participantIds,
        brotherhoodMemberIds: submission.trial_system === 'neophyte'
          ? brotherhoodMemberIds
          : participantIds.filter(id => !completerIds.includes(id)),
        evidence,
        status: decision,
        reviewResult: resultSections.join('\n\n'),
        completerProgress
      });

      await message.edit({
        flags: MessageFlags.IsComponentsV2,
        components: [card],
        attachments: evidence.map(file => ({ id: file.id })),
        allowedMentions: { parse: [] }
      });
      await message.reactions.removeAll().catch(error => {
        console.error('Could not remove final Trial review reactions:', error);
      });
    } catch (error) {
      console.error('Trial review reaction could not be processed:', error);
      if (resolvedReaction && user?.id) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
      }
    } finally {
      if (lockAcquired && message) processingTrialReviews.delete(message.id);
    }
  });
}

module.exports = { registerTrialReview };
