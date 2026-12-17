'use strict';

const { getWeeklyLeaderboard } = require('../../database/repositories/points');
const { getSetting, setSetting } = require('../../database/repositories/settings');

function formatLeaderboard(entries) {
  if (entries.length === 0) return 'No AAR Points have been recorded this week.';

  return entries.map(entry =>
    `**#${entry.position}** <@${entry.userId}> — **${Number(entry.points.toFixed(2)).toString()} AAR Points**`
  ).join('\n');
}

async function refreshLeaderboard(client, config) {
  const channelId = config.channels.leaderboard;
  if (!channelId) throw new Error('Leaderboard channel is not configured.');

  const channel = await client.channels.fetch(channelId);
  if (!channel?.isTextBased() || !channel.isSendable()) {
    throw new Error('Leaderboard channel is unavailable.');
  }

  const entries = await getWeeklyLeaderboard(10);
  const content = [
    '**WHITE SCARS — WEEKLY AAR POINTS TOP 10**',
    '',
    formatLeaderboard(entries),
    '',
    `Last updated: <t:${Math.floor(Date.now() / 1000)}:F>`
  ].join('\n');

  const settingKey = 'leaderboard_message_id';
  const messageId = await getSetting(settingKey);
  let message = null;

  if (messageId) {
    try {
      message = await channel.messages.fetch(messageId);
    } catch {
      message = null;
    }
  }

  if (message) {
    await message.edit({ content, allowedMentions: { parse: [] } });
  } else {
    message = await channel.send({ content, allowedMentions: { parse: [] } });
    await setSetting(settingKey, message.id);
  }

  return { entries: entries.length, messageId: message.id };
}

module.exports = { refreshLeaderboard, formatLeaderboard };
