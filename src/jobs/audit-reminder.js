'use strict';

const { ChannelType, PermissionsBitField } = require('discord.js');

// Discord requires the companion bot's role to retain channel access.
// This role is an access exception only; it is never a reminder recipient.
const AUDIT_REMINDER_COMPANION_BOT_ROLE_ID = '1579886080914620480';
const { getSetting, setSetting } = require('../database/repositories/settings');

function monthKey(now = new Date()) {
  const wib = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return `${wib.getUTCFullYear()}-${String(wib.getUTCMonth() + 1).padStart(2, '0')}`;
}

async function restrictPrivateThreadMembers(thread, allowedMemberIds) {
  if (!thread?.members?.fetch || !thread.members.remove) {
    throw new Error('Private thread membership cannot be verified or restricted.');
  }

  const allowed = new Set(allowedMemberIds);
  const existingMembers = await thread.members.fetch();
  let removed = 0;

  for (const memberId of existingMembers.keys()) {
    if (allowed.has(memberId)) continue;
    await thread.members.remove(memberId);
    removed += 1;
  }

  return removed;
}

function getUnauthorizedAuditChannelOverwrites(channel, authorizedRoleIds, botMember, guildId, additionalAccessRoleIds = []) {
  const restrictedPermissions = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.ManageThreads,
    PermissionsBitField.Flags.Administrator
  ];
  const allowedOverwriteIds = new Set([
    ...authorizedRoleIds,
    ...additionalAccessRoleIds,
    botMember?.id,
    ...(botMember?.roles?.cache?.keys?.() || [])
  ].filter(Boolean));
  allowedOverwriteIds.delete(guildId);

  return [...(channel.permissionOverwrites?.cache?.values?.() || [])].flatMap(overwrite => {
    if (allowedOverwriteIds.has(overwrite.id)) return [];
    const permissions = restrictedPermissions.filter(permission => overwrite.allow.has(permission));
    return permissions.length > 0 ? [{ id: overwrite.id, permissions }] : [];
  });
}

function getUnauthorizedAuditChannelMembers(channel, members, authorizedRoleIds, guildOwnerId, additionalAccessRoleIds = []) {
  const restrictedPermissions = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.ManageThreads,
    PermissionsBitField.Flags.Administrator
  ];

  return members.filter(member => {
    // The guild owner has unavoidable platform-level access and is not added as a thread recipient.
    if (member.user.bot || member.id === guildOwnerId) return false;
    const authorized = authorizedRoleIds.some(roleId => member.roles.cache.has(roleId));
    const additionalAccess = additionalAccessRoleIds.some(roleId => member.roles.cache.has(roleId));
    if (authorized || additionalAccess) return false;
    const effective = channel.permissionsFor(member);
    return Boolean(effective && restrictedPermissions.some(permission => effective.has(permission)));
  });
}

async function runAuditCleanupReminder(client, config) {
  const channelId = config.channels.auditReminder;
  if (!channelId) throw new Error('Restricted audit reminder channel is not configured.');

  // Include the destination in the key so a reminder already posted in the former
  // Gathering of Khans channel does not suppress publication in the new restricted channel.
  const key = `audit_cleanup_reminder_${channelId}_${monthKey()}`;
  const alreadySent = await getSetting(key);
  if (alreadySent) return { status: 'already_sent', threadId: alreadySent };

  const guild = await client.guilds.fetch(config.discord.guildId);
  const channel = await guild.channels.fetch(channelId);
  if (!channel?.isTextBased() || !channel.threads?.create) {
    throw new Error('Configured restricted audit reminder channel cannot host a private reminder thread.');
  }

  // Startup member reconciliation is the sole full-guild member fetch.
  // Do not issue another gateway request here; fail safely and let the scheduler retry
  // if the verified member cache is not complete.
  const members = guild.members.cache;
  if (
    !members ||
    members.size === 0 ||
    !Number.isInteger(guild.memberCount) ||
    members.size < guild.memberCount
  ) {
    throw new Error('Guild member cache was incomplete; private reminder recipients were not selected.');
  }

  const authorizedRoleIds = [
    config.roles.administrator,
    config.roles.greatKhan
  ].filter(Boolean);
  const botMember = guild.members.me;
  const unauthorizedOverwrites = getUnauthorizedAuditChannelOverwrites(
    channel,
    authorizedRoleIds,
    botMember,
    guild.id,
    [AUDIT_REMINDER_COMPANION_BOT_ROLE_ID]
  );
  if (unauthorizedOverwrites.length > 0) {
    const details = unauthorizedOverwrites.map(item =>
      `${item.id} grants ${item.permissions.map(permission => {
        if (permission === PermissionsBitField.Flags.ViewChannel) return 'View Channel';
        if (permission === PermissionsBitField.Flags.ManageThreads) return 'Manage Threads';
        return 'Administrator';
      }).join(', ')}`
    );
    throw new Error(
      'An unauthorized channel permission overwrite grants access to the restricted audit reminder channel; refusing to publish. Check: ' +
      details.join('; ')
    );
  }

  const unauthorizedManagers = getUnauthorizedAuditChannelMembers(
    channel,
    members,
    authorizedRoleIds,
    guild.ownerId,
    [AUDIT_REMINDER_COMPANION_BOT_ROLE_ID]
  );
  if (unauthorizedManagers.size > 0) {
    const details = unauthorizedManagers.map(member => {
      const effective = channel.permissionsFor(member);
      const permissions = [];
      if (effective?.has(PermissionsBitField.Flags.ViewChannel)) permissions.push('View Channel');
      if (effective?.has(PermissionsBitField.Flags.ManageThreads)) permissions.push('Manage Threads');
      if (effective?.has(PermissionsBitField.Flags.Administrator)) permissions.push('Administrator');
      const roles = member.roles.cache
        .filter(role => role.id !== guild.id)
        .map(role => role.name);
      return [
        member.displayName || member.user.username,
        `roles: ${roles.length ? roles.join(', ') : 'none'}`,
        `permissions: ${permissions.join(', ')}`
      ].join(' | ');
    });
    throw new Error(
      'A member outside Administrator/Great Khan can view or manage the restricted audit reminder channel; refusing to publish. Check: ' +
      details.join('; ')
    );
  }

  const recipients = members.filter(member =>
    !member.user.bot && authorizedRoleIds.some(roleId => member.roles.cache.has(roleId))
  );

  const botPermissions = botMember ? channel.permissionsFor(botMember) : null;
  const requiredBotPermissions = [
    PermissionsBitField.Flags.ViewChannel,
    PermissionsBitField.Flags.SendMessages,
    PermissionsBitField.Flags.CreatePrivateThreads,
    PermissionsBitField.Flags.SendMessagesInThreads,
    PermissionsBitField.Flags.ManageThreads
  ];
  if (!botPermissions || requiredBotPermissions.some(permission => !botPermissions.has(permission))) {
    throw new Error('Zarts bot is missing required permissions in the restricted audit reminder channel.');
  }

  if (recipients.size === 0) {
    throw new Error('No Administrator or Great Khan recipients were found.');
  }

  const threadName = `Audit Cleanup Reminder ${monthKey()}`;
  const activeThreads = await channel.threads.fetchActive();
  let thread = activeThreads.threads.find(item => item.name === threadName) || null;
  if (!thread) {
    thread = await channel.threads.create({
      name: threadName,
      type: ChannelType.PrivateThread,
      autoArchiveDuration: 1440,
      invitable: false,
      reason: 'Monthly restricted audit cleanup reminder'
    });
  }

  await restrictPrivateThreadMembers(thread, [
    ...recipients.keys(),
    client.user.id
  ]);

  for (const member of recipients.values()) {
    await thread.members.add(member.id);
  }

  const marker = `[ZARTS-AUDIT-REMINDER:${monthKey()}]`;
  const recentMessages = await thread.messages.fetch({ limit: 50 });
  const existingMessage = recentMessages.find(message => message.content.includes(marker));
  if (!existingMessage) {
    await thread.send({
      content: [
        marker,
        '**Monthly Chapter Audit Reminder**',
        '',
        'Please review the Chapter audit log and use the /auditlog cleanup command to preview and remove records older than 30 days.',
        'Cleanup is manual and requires confirmation.'
      ].join('\n'),
      allowedMentions: { parse: [] }
    });
  }

  await setSetting(key, thread.id);
  return {
    status: existingMessage ? 'already_sent' : 'sent',
    threadId: thread.id,
    recipientCount: recipients.size
  };
}

module.exports = {
  runAuditCleanupReminder,
  monthKey,
  restrictPrivateThreadMembers,
  getUnauthorizedAuditChannelMembers,
  getUnauthorizedAuditChannelOverwrites,
  AUDIT_REMINDER_COMPANION_BOT_ROLE_ID
};
