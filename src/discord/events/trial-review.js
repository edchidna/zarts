'use strict';

const { Events, MessageFlags } = require('discord.js');
const {
  getTrialSubmissionByMessageId,
  getTrialReviewDataByMessageId,
  reviewTrialSubmission,
  finalizeNeophyteTrialApproval
} = require('../../database/repositories/trials');
const {
  getKeshigSubmissionByMessageId,
  getKeshigReviewDataByMessageId,
  reviewKeshigSubmission
} = require('../../database/repositories/keshig');
const { recordAuditEvent } = require('../../database/repositories/audit');
const { syncPendingRoleActions } = require('../../features/ranks/role-actions');
const { publishPendingGraduationDecrees } = require('../../features/neophyte-trials/decree');
const { getSignerRank } = require('../../features/promotions/discord');
const { updatePromotionNickname } = require('../../features/promotions/nickname');
const { getTrialKeys } = require('../../features/trials/eligibility');
const { buildTrialReviewCard, formatPoints } = require('../review-cards');
const { refreshLeaderboard } = require('../../features/leaderboard/refresh');

const processingTrialReviews = new Map();

async function acquireReviewLock(messageId) {
  const previous = processingTrialReviews.get(messageId);
  if (previous) await previous;

  let release;
  const lock = new Promise(resolve => { release = resolve; });
  processingTrialReviews.set(messageId, lock);

  return () => {
    if (processingTrialReviews.get(messageId) === lock) {
      processingTrialReviews.delete(messageId);
    }
    release();
  };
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

function parseIds(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

async function fetchNeophyteRoleStatus(guild, userId, roleId, label) {
  try {
    const member = await guild.members.fetch(userId);
    return Boolean(roleId && member.roles.cache.has(roleId));
  } catch (error) {
    console.warn(
      `Could not verify the Neophyte role for ${label} ${userId}; role-dependent reward/graduation will be withheld.`,
      error.message
    );
    return null;
  }
}


async function processKeshigReview(message, reaction, user, decision, config, permissionPolicy) {
  const submission = await getKeshigSubmissionByMessageId(message.id);
  if (!submission) return false;
  if (!config.channels.advancedTrialReview ||
      message.channelId !== config.channels.advancedTrialReview) {
    await reaction.users.remove(user.id).catch(() => {});
    return true;
  }

  const reviewer = await message.guild.members.fetch(user.id);
  if (!permissionPolicy.canReviewKeshigTrial(reviewer)) {
    await reaction.users.remove(user.id).catch(() => {});
    await recordAuditEvent({
      eventType: 'permission_denied',
      actorUserId: user.id,
      actorTag: user.tag,
      commandName: 'trial_review_reaction',
      details: { submissionId: Number(submission.id), decision },
      denialReason: 'Keshig NCO+ review authority required'
    });
    return true;
  }
  const pendingData = await getKeshigReviewDataByMessageId(message.id);
  const participantIds = (pendingData.members || [])
    .filter(member => Number(member.is_participant) === 1)
    .map(member => String(member.user_id));
  if (participantIds.includes(String(user.id))) {
    await reaction.users.remove(user.id).catch(() => {});
    await recordAuditEvent({
      eventType: 'trial_self_review_blocked',
      actorUserId: user.id,
      actorTag: user.tag,
      commandName: 'trial_review_reaction',
      details: { submissionId: Number(submission.id), decision }
    });
    return true;
  }

  const result = await reviewKeshigSubmission({
    submissionId: Number(submission.id),
    reviewerId: user.id,
    decision
  });
  if (!['approved', 'rejected'].includes(result.status)) {
    await message.reactions.removeAll().catch(() => {});
    return true;
  }

  const reviewData = await getKeshigReviewDataByMessageId(message.id);
  const completerIds = reviewData.members
    .filter(member => Number(member.is_completer) === 1)
    .map(member => String(member.user_id));
  const finalParticipants = reviewData.members
    .filter(member => Number(member.is_participant) === 1)
    .map(member => String(member.user_id));
  const brotherhoodMemberIds = reviewData.members
    .filter(member => Number(member.is_participant) === 1 && Number(member.is_submitter) !== 1)
    .map(member => String(member.user_id));
  const progression = {};
  for (const item of result.progression || []) progression[item.userId] = item;

  const sections = [
    `**Decision:** ${decision.toUpperCase()}`,
    `**Reviewer:** <@${user.id}>`,
    `**Reviewed:** <t:${Math.floor(Date.now() / 1000)}:F>`
  ];
  if (decision === 'approved') {
    if (submission.trial_key === 'ebon_keshig') {
      sections.push(
        reviewData && JSON.parse(submission.details_json || '{}').result === 'Victory'
          ? '**Progression:** One approved Victory recorded for each eligible Trial Completer (maximum 5/5).'
          : '**Progression:** Defeat approved; no Ebon Keshig Victory progress awarded.'
      );
    } else {
      const newlyCompleted = (result.progression || []).filter(item => item.newlyCompleted).length;
      sections.push(`**Progression:** ${newlyCompleted} new individual map completion(s) recorded. Previously completed maps received no duplicate credit.`);
    }
  } else {
    sections.push('No Keshig progression was awarded.');
  }

  const card = buildTrialReviewCard({
    submission,
    completerIds,
    participantIds: finalParticipants,
    brotherhoodMemberIds,
    evidence: reviewData.evidence,
    status: decision,
    reviewResult: sections.join('\\n\\n'),
    keshigProgress: progression
  });
  try {
    await message.edit({
      flags: MessageFlags.IsComponentsV2,
      components: [card],
      attachments: reviewData.evidence.map(file => ({ id: file.id })),
      allowedMentions: { parse: [] }
    });
  } catch (editError) {
    console.error(`Could not update Keshig Trial #${submission.id} review card after decision:`, editError);
  } finally {
    await message.reactions.removeAll().catch(() => {});
  }
  return true;
}

function registerTrialReview(client, { config, permissionPolicy }) {
  client.on(Events.MessageReactionAdd, async (reaction, user) => {
    if (user.bot) return;

    let resolvedReaction = reaction;
    let message = null;
    let releaseLock = null;
    let decisionCommitted = false;

    try {
      if (resolvedReaction.partial) resolvedReaction = await resolvedReaction.fetch();
      message = resolvedReaction.message;
      if (message?.partial) message = await message.fetch();

      if (!message?.guild || message.author?.id !== client.user.id) return;
      const emoji = resolvedReaction.emoji.name;
      if (!['✅', '❌'].includes(emoji)) return;

      const submission = await getTrialSubmissionByMessageId(message.id);
      if (!submission) {
        const handledKeshig = await processKeshigReview(
          message, resolvedReaction, user, emoji === '✅' ? 'approved' : 'rejected', config, permissionPolicy
        );
        if (!handledKeshig) await resolvedReaction.users.remove(user.id).catch(() => {});
        return;
      }

      const expectedChannelId = getReviewChannelId(config, submission.trial_system);
      if (!expectedChannelId || message.channelId !== expectedChannelId) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
        return;
      }

      // Serialize one review card at a time. A second officer's valid reaction
      // stays in place while the first decision is being committed and rendered.
      releaseLock = await acquireReviewLock(message.id);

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

      const participantIds = parseIds(submission.participants_json);
      const canSelfReviewNeophyte =
        submission.trial_system === 'neophyte' &&
        permissionPolicy.canReviewNeophyteTrial(reviewer);
      if (
        participantIds.includes(String(user.id)) &&
        !canSelfReviewNeophyte
      ) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
        await recordAuditEvent({
          eventType: 'trial_self_review_blocked',
          actorUserId: user.id,
          actorTag: user.tag,
          commandName: 'trial_review_reaction',
          details: { submissionId: Number(submission.id), decision: emoji }
        });
        return;
      }

      const decision = emoji === '✅' ? 'approved' : 'rejected';
      const result = await reviewTrialSubmission({
        submissionId: Number(submission.id),
        reviewerId: user.id,
        decision,
        roleIds: config.rankRoles,
        approverRankName: getSignerRank(reviewer, config),
        deferNeophytePostReview: submission.trial_system === 'neophyte',
        allowNeophyteSelfReview: canSelfReviewNeophyte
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
        if (result.status === 'already_reviewed') {
          await message.reactions.removeAll().catch(() => {});
        } else {
          await resolvedReaction.users.remove(user.id).catch(() => {});
        }
        return;
      }

      decisionCommitted = true;

      // Neophyte role checks, rewards and graduation are follow-up work. The
      // approval/rejection and trial progression have already been committed.
      if (decision === 'approved' && submission.trial_system === 'neophyte') {
        const brotherhoodMemberIds = parseIds(submission.brotherhood_member_ids_json);
        const completerIdsForReview = parseIds(submission.completers_json);
        const roleChecks = await Promise.all([
          ...completerIdsForReview.map(async userId => [
            'completer',
            userId,
            await fetchNeophyteRoleStatus(
              message.guild,
              userId,
              config.rankRoles.neophyte,
              'Trial Completer'
            )
          ]),
          ...brotherhoodMemberIds.map(async userId => [
            'brotherhood',
            userId,
            await fetchNeophyteRoleStatus(
              message.guild,
              userId,
              config.rankRoles.neophyte,
              'Brotherhood Member'
            )
          ])
        ]);

        const completerNeophyteRoleStatuses = {};
        const brotherhoodMemberRoleStatuses = {};
        for (const [type, userId, status] of roleChecks) {
          if (type === 'completer') completerNeophyteRoleStatuses[userId] = status;
          else brotherhoodMemberRoleStatuses[userId] = status;
        }

        try {
          const finalization = await finalizeNeophyteTrialApproval({
            submissionId: Number(submission.id),
            reviewerId: user.id,
            roleIds: config.rankRoles,
            approverRankName: getSignerRank(reviewer, config),
            brotherhoodMemberRoleStatuses,
            completerNeophyteRoleStatuses
          });
          if (finalization.status === 'finalized') {
            result.graduatedUserIds = finalization.graduatedUserIds;
            result.pointChanges = finalization.pointChanges;
          } else {
            console.warn(
              `Neophyte Trial #${submission.id} was approved, but post-review finalization returned ${finalization.status}.`
            );
            result.graduatedUserIds = [];
            result.pointChanges = [];
          }
        } catch (error) {
          console.error(
            `Neophyte Trial #${submission.id} was approved, but role-dependent follow-up processing failed:`,
            error
          );
          result.graduatedUserIds = [];
          result.pointChanges = [];
        }
      }

      const completerIds = parseIds(submission.completers_json);
      const completerProgress = {};
      if (submission.trial_system === 'neophyte') {
        const progress = await Promise.all(completerIds.map(async userId => [
          userId,
          (await getTrialKeys(userId, 'neophyte')).size
        ]));
        for (const [userId, completed] of progress) completerProgress[userId] = completed;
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
            return `<@${userId}>: **${completerProgress[userId]}/3 Trials completed**${graduated ? ' • **GRADUATED**' : ''}`;
          });
          resultSections.push(
            `**Trial Progression Awarded**\n${progressionLines.join('\n')}`
          );

          const rewardLines = (result.pointChanges || []).map(change =>
            `<@${change.userId}>: ${formatPoints(change.previousTotal)} → ${formatPoints(change.newTotal)} (+${formatPoints(change.awardedPoints)} Saga Points)${change.hasNeophyteRoleAtReview === true ? ' — still holds Neophyte role; no reward' : change.hasNeophyteRoleAtReview === null ? ' — Neophyte role could not be verified; no reward' : ''}`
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

      try {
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
            ? parseIds(submission.brotherhood_member_ids_json)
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
      } catch (editError) {
        console.error(`Could not update Trial #${submission.id} review card after decision:`, editError);
      } finally {
        await message.reactions.removeAll().catch(error => {
          console.error('Could not remove final Trial review reactions:', error);
        });
      }

      // Leaderboard refresh and Neophyte Discord role synchronization are
      // follow-up actions after the review card is finalized.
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
              console.warn(
                `Neophyte graduation completed for ${userId}, but the final Discord role state was not verified; nickname update skipped.`
              );
              continue;
            }

            try {
              const nicknameResult = await updatePromotionNickname(graduatedMember, config);
              if (nicknameResult.status === 'failed') {
                console.error(
                  `Neophyte graduation succeeded for ${userId}, but the Scout nickname could not be updated:`,
                  nicknameResult.error
                );
              }
            } catch (error) {
              console.error(
                `Neophyte graduation succeeded for ${userId}, but the Scout nickname update failed:`,
                error
              );
            }
          } catch (error) {
            console.error(
              `Could not verify graduation roles for ${userId}; nickname update skipped:`,
              error
            );
          }
        }
        await publishPendingGraduationDecrees(client, config);
      }
    } catch (error) {
      console.error('Trial review reaction could not be processed:', error);
      if (decisionCommitted && message) {
        await message.reactions.removeAll().catch(() => {});
      } else if (resolvedReaction && user?.id) {
        await resolvedReaction.users.remove(user.id).catch(() => {});
      }
    } finally {
      releaseLock?.();
    }
  });
}

module.exports = { registerTrialReview };
