'use strict';

const { execute } = require('../../database/client');
const {
  updateHuntRewardGrant,
  getHuntRewardGrant
} = require('../../database/repositories/hunts');
const { recordAuditEvent } = require('../../database/repositories/audit');

async function alertNco(client, config, message) {
  const channelId = config.channels.ncoReview;
  if (!channelId) {
    console.error('NCO Review channel is not configured; Hunt reward alert:', message);
    return;
  }
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel?.isTextBased() || !channel.isSendable()) {
      throw new Error('NCO Review channel is unavailable.');
    }
    await channel.send({
      content: message,
      allowedMentions: { parse: [] }
    });
  } catch (error) {
    console.error('Could not send Hunt reward safety alert:', error);
  }
}

async function reconcileApprovedHuntReward({
  client,
  guild,
  config,
  submissionId,
  userId,
  roleId,
  testMode = false
}) {
  if (testMode || process.env.ZARTS_TEST_MODE?.trim().toLowerCase() === 'true') return { status: 'blocked_test_mode' };
  let member;
  let role;

  try {
    member = await guild.members.fetch(userId);
    role = await guild.roles.fetch(roleId);
    if (!member || member.user.bot || !role) {
      throw new Error('The Hunt completer or configured reward role is unavailable.');
    }
  } catch (error) {
    await updateHuntRewardGrant({
      submissionId, userId, roleId, status: 'failed'
    });
    await alertNco(
      client,
      config,
      `Hunt #${submissionId}: could not verify reward role ${roleId} for member ${userId}. Manual review required. Details: ${error.message}`
    );
    return { status: 'failed' };
  }

  const prior = await execute({
    sql: `
      SELECT COUNT(*) AS count
      FROM hunt_reward_grants
      WHERE user_id = ? AND role_id = ?
        AND submission_id <> ? AND grant_status = 'granted'
    `,
    args: [userId, roleId, submissionId]
  });
  const hasPriorGrant = Number(prior.rows[0]?.count || 0) > 0;
  const memberHasRole = member.roles.cache.has(roleId);

  if (hasPriorGrant && memberHasRole) {
    await updateHuntRewardGrant({
      submissionId, userId, roleId, status: 'granted'
    });
    return { status: 'already_granted' };
  }

  if (hasPriorGrant !== memberHasRole) {
    await updateHuntRewardGrant({
      submissionId, userId, roleId, status: 'conflict'
    });
    const reason = hasPriorGrant
      ? 'Database records a previous grant, but the member no longer has the Discord role.'
      : 'Member already has the Discord role, but no previous approved Hunt grant exists.';
    await alertNco(
      client,
      config,
      `HUNT REWARD DISCREPANCY — Submission #${submissionId}\nMember: <@${userId}>\nRole ID: ${roleId}\n${reason}\nNo role was removed or changed automatically. NCO/Auxiliary Officer may investigate; High Officer or above must authorize any correction.`
    );
    await recordAuditEvent({
      eventType: 'hunt_reward_conflict',
      actorUserId: null,
      targetUserId: userId,
      details: { submissionId, roleId, reason }
    });
    return { status: 'conflict' };
  }

  try {
    await member.roles.add(role, `Approved White Scars Hunt #${submissionId}`);
    await updateHuntRewardGrant({
      submissionId, userId, roleId, status: 'granted'
    });
    return { status: 'granted' };
  } catch (error) {
    await updateHuntRewardGrant({
      submissionId, userId, roleId, status: 'failed'
    });
    await alertNco(
      client,
      config,
      `Hunt #${submissionId}: Discord could not grant reward role ${roleId} to <@${userId}>. No role was removed. Manual review required. Details: ${error.message}`
    );
    return { status: 'failed' };
  }
}

async function resolveHuntRewardConflict({
  guild,
  submissionId,
  userId,
  roleId,
  actorUserId,
  action,
  reason,
  testMode = false
}) {
  if (testMode) return { status: 'blocked_test_mode' };
  if (!['grant', 'remove'].includes(action)) {
    throw new TypeError('Hunt reward resolution action must be grant or remove.');
  }
  if (!actorUserId || !reason?.trim()) {
    throw new TypeError('A resolving officer and reason are required.');
  }

  const grant = await getHuntRewardGrant({ submissionId, userId, roleId });
  if (!grant) return { status: 'grant_record_not_found' };
  if (!['conflict', 'failed', 'pending', 'granted'].includes(grant.grant_status)) {
    return { status: 'not_resolvable', currentStatus: grant.grant_status };
  }

  const member = await guild.members.fetch(userId);
  const role = await guild.roles.fetch(roleId);
  if (!member || member.user.bot || !role) {
    throw new Error('The Hunt completer or reward role could not be found.');
  }

  const hasRole = member.roles.cache.has(roleId);
  if (action === 'grant') {
    if (!hasRole) {
      await member.roles.add(role, `Authorized Hunt reward correction by ${actorUserId}: ${reason}`);
    }
    await updateHuntRewardGrant({
      submissionId, userId, roleId, status: 'granted'
    });
  } else {
    if (hasRole) {
      await member.roles.remove(role, `Authorized Hunt reward removal by ${actorUserId}: ${reason}`);
    }
    await updateHuntRewardGrant({
      submissionId, userId, roleId, status: 'revoked'
    });
  }

  await recordAuditEvent({
    eventType: 'hunt_reward_conflict_resolved',
    actorUserId,
    targetUserId: userId,
    details: {
      submissionId,
      roleId,
      action,
      reason,
      previousStatus: grant.grant_status
    }
  });

  return { status: 'resolved', action, previousStatus: grant.grant_status };
}

module.exports = {
  reconcileApprovedHuntReward,
  resolveHuntRewardConflict,
  alertNco
};
