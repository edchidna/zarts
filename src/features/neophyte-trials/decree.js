'use strict';

const { Events } = require('discord.js');
const fs = require('node:fs');
const path = require('node:path');

const { createHash } = require('node:crypto');
const {
  getPendingGraduationDecrees,
  updateGraduationDecrees
} = require('../../database/repositories/role-actions');

function renderGraduationDecree(
  template,
  graduateIds,
  approvingOfficerId,
  approvingOfficerRank,
  windspeakerRoleId,
  whiteScarsRoleId
) {
  if (!template || typeof template !== 'string') {
    throw new Error('The approved Neophyte graduation decree template is not configured.');
  }
  if (
    !Array.isArray(graduateIds) ||
    graduateIds.length < 1 ||
    graduateIds.length > 2 ||
    new Set(graduateIds).size !== graduateIds.length
  ) {
    throw new TypeError('A graduation decree must contain one or two unique graduates.');
  }
  if (!approvingOfficerId || !approvingOfficerRank) {
    throw new TypeError('The approving officer identity and Chapter rank are required.');
  }

  const required = [
    '{{GRADUATES}}',
    '{{APPROVING_OFFICER}}',
    '{{APPROVING_OFFICER_RANK}}',
    '{{WINDSPEAKER_BROTHERHOOD}}',
    '{{WHITE_SCARS}}'
  ];
  const missing = required.filter(token => !template.includes(token));
  if (missing.length > 0) {
    throw new Error(
      'The graduation decree template must include ' + missing.join(', ') + ' placeholders.'
    );
  }

  if (!windspeakerRoleId) {
    throw new TypeError('The Windspeaker Brotherhood role ID is required for the graduation decree.');
  }
  if (!whiteScarsRoleId) {
    throw new TypeError('The White Scars Chapter role ID is required for the graduation decree.');
  }

  const graduates = graduateIds.map(id => `<@${id}>`).join(' & ');
  return template
    .replaceAll('{{GRADUATES}}', graduates)
    .replaceAll('{{APPROVING_OFFICER}}', `<@${approvingOfficerId}>`)
    .replaceAll('{{APPROVING_OFFICER_RANK}}', String(approvingOfficerRank))
    .replaceAll('{{WINDSPEAKER_BROTHERHOOD}}', `<@&${windspeakerRoleId}>`)
    .replaceAll('{{WHITE_SCARS}}', `<@&${whiteScarsRoleId}>`);
}

function createGraduationNonce(submissionId, approvingOfficerId) {
  const key = `${submissionId}:${approvingOfficerId}`;
  const digest = createHash('sha256').update(key).digest('hex').slice(0, 20);
  return `grad-${digest}`;
}

async function publishPendingGraduationDecrees(client, config) {
  const pending = await getPendingGraduationDecrees();
  const groups = new Map();

  for (const item of pending) {
    const key = `${item.third_trial_submission_id}:${item.approving_officer_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  const results = [];
  for (const [groupKey, items] of groups) {
    const graduateIds = items.map(item => String(item.user_id));
    const userIds = [...new Set(graduateIds)];
    const approverId = String(items[0].approving_officer_id);
    const approverRank = items[0].approving_officer_rank;

    try {
      const template = config.graduationDecreeTemplate || '';
      if (!template.trim()) {
        await updateGraduationDecrees({
          userIds,
          status: 'pending_template',
          error: 'Awaiting the exact approved Chapter graduation decree text.'
        });
        results.push({ status: 'pending_template', userIds });
        continue;
      }

      const channelId = config.channels.promotion;
      if (!channelId) throw new Error('Promotion announcement channel is not configured.');
      const channel = await client.channels.fetch(channelId);
      if (!channel?.isTextBased() || !channel.isSendable() || !channel.messages?.fetch) {
        throw new Error('Promotion announcement channel is unavailable or cannot be searched.');
      }

      const content = renderGraduationDecree(
        template,
        userIds,
        approverId,
        approverRank,
        config.brotherhoodRoles?.windspeaker,
        config.rankRoles?.whiteScars
      );
      const nonce = createGraduationNonce(
        items[0].third_trial_submission_id,
        approverId
      );

      await updateGraduationDecrees({
        userIds,
        status: 'pending_publish',
        error: null
      });

      const recentMessages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
      const existing = recentMessages?.find(message =>
        message.author?.id === client.user.id &&
        String(message.nonce || '') === nonce
      );

      if (existing) {
        await updateGraduationDecrees({
          userIds,
          status: 'published',
          messageId: existing.id,
          error: null
        });
        results.push({ status: 'published', userIds, messageId: existing.id, recovered: true });
        continue;
      }

      const bannerPath = path.resolve(__dirname, '../../../assets/white-scars-promotion-banner.png');
      if (!fs.existsSync(bannerPath)) {
        throw new Error('The shared White Scars promotion banner is missing at assets/white-scars-promotion-banner.png.');
      }

      const message = await channel.send({
        content,
        files: [{ attachment: bannerPath, name: 'white-scars-promotion-banner.png' }],
        nonce,
        enforceNonce: true,
        allowedMentions: {
          parse: [],
          users: [...new Set([...userIds, approverId])],
          roles: [
            String(config.brotherhoodRoles.windspeaker),
            String(config.rankRoles.whiteScars)
          ]
        }
      });

      await updateGraduationDecrees({
        userIds,
        status: 'published',
        messageId: message.id,
        error: null
      });
      results.push({ status: 'published', userIds, messageId: message.id });
    } catch (error) {
      try {
        await updateGraduationDecrees({
          userIds,
          status: 'failed',
          error: error.message
        });
      } catch (stateError) {
        console.error('Could not persist graduation decree failure state:', stateError);
      }
      console.error(`Neophyte graduation decree group ${groupKey} could not be published:`, error);
      results.push({ status: 'failed', userIds, error: error.message });
    }
  }

  return results;
}

function registerGraduationDecreeRecovery(client, config) {
  client.once(Events.ClientReady, async () => {
    try {
      const results = await publishPendingGraduationDecrees(client, config);
      const published = results.filter(result => result.status === 'published').length;
      const pendingTemplate = results.filter(result => result.status === 'pending_template').length;
      const failed = results.filter(result => result.status === 'failed').length;
      console.log(
        `Neophyte graduation decree recovery completed: ${published} published, ` +
        `${pendingTemplate} awaiting exact template, ${failed} failed.`
      );
    } catch (error) {
      console.error('Pending Neophyte graduation decree recovery failed:', error);
    }
  });
}

module.exports = {
  registerGraduationDecreeRecovery,
  renderGraduationDecree,
  createGraduationNonce,
  publishPendingGraduationDecrees
};
