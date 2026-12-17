'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Events } = require('discord.js');
const { PROMOTION_DECREE_TEMPLATES } = require('./decree-catalog');

const {
  getPromotionDecree,
  getPendingPromotionDecrees,
  updatePromotionDecree
} = require('../../database/repositories/promotions');

function getPromotionAffiliationRoleId(decree, config) {
  const key = String(decree.affiliation_key || '');
  const brotherhoodRoleId = config?.brotherhoodRoles?.[key];
  if (brotherhoodRoleId) return brotherhoodRoleId;

  const auxiliaryRoleKeys = {
    brotherhood_of_the_forge: 'techmarines',
    reclusiam_of_the_storm: 'chaplains',
    brotherhood_of_the_storm: 'stormseers',
    apothecarion_of_the_khan: 'emchis'
  };
  const departmentKey = auxiliaryRoleKeys[key];
  return departmentKey
    ? config?.auxiliaryAffiliationRoles?.[departmentKey] || null
    : null;
}

function getPromotionDecreeTemplate(decree) {
  const rankKey = String(decree?.rank_key || '');
  return PROMOTION_DECREE_TEMPLATES[rankKey]?.template ||
    PROMOTION_DECREE_TEMPLATES['main:' + rankKey]?.template ||
    '';
}

function renderPromotionDecree(template, decree, config) {
  if (typeof template !== 'string' || !template.trim()) {
    throw new Error('The approved promotion decree template is not configured.');
  }

  const required = ['{{MEMBER}}', '{{BROTHERHOOD}}', '{{SIGNER}}', '{{SIGNER_RANK}}', '{{WHITE_SCARS}}'];
  const missing = required.filter(token => !template.includes(token));
  if (missing.length > 0) {
    throw new Error('The promotion decree template is missing required placeholder(s): ' + missing.join(', '));
  }

  const whiteScarsRoleId = config?.rankRoles?.whiteScars;
  if (!whiteScarsRoleId) {
    throw new Error('The White Scars Chapter role is not configured for promotion decrees.');
  }

  const affiliationRoleId = getPromotionAffiliationRoleId(decree, config);
  if (!affiliationRoleId) {
    throw new Error('The selected Brotherhood role is not configured for this promotion decree.');
  }

  return template
     .replaceAll('{{MEMBER}}', '<@' + decree.user_id + '>')
    .replaceAll('{{RANK}}', String(decree.rank_name))
    .replaceAll('{{BROTHERHOOD}}', '<@&' + affiliationRoleId + '>')
    .replaceAll('{{SIGNER}}', '<@' + decree.actor_user_id + '>')
    .replaceAll('{{SIGNER_RANK}}', String(decree.actor_rank_name))
    .replaceAll('{{WHITE_SCARS}}', '<@&' + whiteScarsRoleId + '>');
}

async function publishPromotionDecree(client, config, decreeId) {
  const decree = await getPromotionDecree(decreeId);
  if (!decree) return { status: 'not_found' };
  if (decree.status === 'published') {
    return { status: 'published', messageId: decree.message_id };
  }

  const template = getPromotionDecreeTemplate(decree);
  if (!template.trim()) {
    await updatePromotionDecree({
      id: decree.id,
      status: 'pending_template',
      error: null
    });
    return { status: 'pending_template' };
  }

  try {
    const content = renderPromotionDecree(template, decree, config);
    const channelId = config.channels.promotion;
    if (!channelId) throw new Error('PROMOTION_CHANNEL_ID is not configured.');

    const channel = await client.channels.fetch(channelId);
    if (!channel || !channel.isTextBased() || !channel.send) {
      throw new Error('The configured promotion announcement channel is unavailable or not text-based.');
    }

    const bannerPath = path.resolve(__dirname, '../../../assets/white-scars-promotion-banner.png');
    if (!fs.existsSync(bannerPath)) {
      throw new Error('The shared White Scars promotion banner is missing at assets/white-scars-promotion-banner.png.');
    }

    const nonce = 'promo-' + String(decree.id);
    const recentMessages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    const existing = recentMessages?.find(message =>
      message.author?.id === client.user.id &&
      String(message.nonce || '') === nonce
    );

    if (existing) {
      await updatePromotionDecree({
        id: decree.id,
        status: 'published',
        messageId: existing.id,
        error: null
      });
      return { status: 'published', messageId: existing.id, recovered: true };
    }

    await updatePromotionDecree({
      id: decree.id,
      status: 'pending_publish',
      error: null
    });

    const message = await channel.send({
      content,
      files: [{ attachment: bannerPath, name: 'white-scars-promotion-banner.png' }],
      nonce,
      enforceNonce: true,
      allowedMentions: {
        parse: [],
        users: [...new Set([String(decree.user_id), String(decree.actor_user_id)])],
        roles: [
          String(getPromotionAffiliationRoleId(decree, config)),
          String(config.rankRoles.whiteScars)
        ]
      }
    });

    await updatePromotionDecree({
      id: decree.id,
      status: 'published',
      messageId: message.id,
      error: null
    });

    return { status: 'published', messageId: message.id };
  } catch (error) {
    await updatePromotionDecree({
      id: decree.id,
      status: 'failed',
      error: error.message
    });
    console.error('Promotion decree publication failed for decree ' + decree.id + ':', error);
    return { status: 'failed', error: error.message };
  }
}

async function publishPendingPromotionDecrees(client, config) {
  const pending = await getPendingPromotionDecrees();
  const results = [];
  for (const row of pending) {
    results.push(await publishPromotionDecree(client, config, Number(row.id)));
  }
  return results;
}

function registerPromotionDecreeRecovery(client, config) {
  client.once(Events.ClientReady, async () => {
    try {
      const results = await publishPendingPromotionDecrees(client, config);
      const published = results.filter(result => result.status === 'published').length;
      const pending = results.filter(result => result.status === 'pending_template').length;
      const failed = results.filter(result => result.status === 'failed').length;
      console.log(
        'Promotion decree recovery completed: ' + published + ' published, ' +
        pending + ' awaiting template, ' + failed + ' failed.'
      );
    } catch (error) {
      console.error('Promotion decree recovery could not complete:', error);
    }
  });
}

module.exports = {
  renderPromotionDecree,
  getPromotionDecreeTemplate,
  getPromotionAffiliationRoleId,
  publishPromotionDecree,
  publishPendingPromotionDecrees,
  registerPromotionDecreeRecovery
};
