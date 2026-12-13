'use strict';

const {
  getPendingGraduationDecrees,
  updateGraduationDecree
} = require('../../database/repositories/role-actions');

function renderGraduationDecree(template, graduateIds, approvingOfficerId) {
  if (!template || typeof template !== 'string') {
    throw new Error('The approved Neophyte graduation decree template is not configured.');
  }
  if (!template.includes('{{GRADUATES}}') || !template.includes('{{APPROVING_OFFICER}}')) {
    throw new Error('The graduation decree template must include {{GRADUATES}} and {{APPROVING_OFFICER}} placeholders.');
  }
  const graduates = graduateIds.map(id => `<@${id}>`).join(' and ');
  return template
    .replaceAll('{{GRADUATES}}', graduates)
    .replaceAll('{{APPROVING_OFFICER}}', `<@${approvingOfficerId}>`);
}

async function publishPendingGraduationDecrees(client, config) {
  const pending = await getPendingGraduationDecrees();
  const groups = new Map();

  for (const item of pending) {
    const key = `${item.third_trial_submission_id}:${item.approving_officer_id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  for (const items of groups.values()) {
    const graduateIds = items.map(item => String(item.user_id));
    const approverId = String(items[0].approving_officer_id);

    const template = config.graduationDecreeTemplate || '';
    if (!template) {
      for (const item of items) {
        await updateGraduationDecree({
          userId: String(item.user_id),
          status: 'pending_template',
          error: 'Awaiting the exact approved Chapter graduation decree text.'
        });
      }
      continue;
    }

    try {
      const channelId = config.channels.promotion;
      if (!channelId) throw new Error('Promotion announcement channel is not configured.');
      const channel = await client.channels.fetch(channelId);
      if (!channel?.isTextBased() || !channel.isSendable()) {
        throw new Error('Promotion announcement channel is unavailable.');
      }

      const content = renderGraduationDecree(
        template,
        graduateIds,
        approverId
      );
      const message = await channel.send({
        content,
        allowedMentions: { users: [...graduateIds, approverId] }
      });

      for (const item of items) {
        await updateGraduationDecree({
          userId: String(item.user_id),
          status: 'published',
          messageId: message.id
        });
      }
    } catch (error) {
      for (const item of items) {
        await updateGraduationDecree({
          userId: String(item.user_id),
          status: 'failed',
          error: error.message
        });
      }
      console.error('Neophyte graduation decree could not be published:', error);
    }
  }
}

function registerGraduationDecreeRecovery(client, config) {
  client.once('ready', async () => {
    try {
      await publishPendingGraduationDecrees(client, config);
    } catch (error) {
      console.error('Pending Neophyte graduation decree recovery failed:', error);
    }
  });
}

module.exports = {
  registerGraduationDecreeRecovery,
  renderGraduationDecree,
  publishPendingGraduationDecrees
};
