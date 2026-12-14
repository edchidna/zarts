'use strict';

const { EmbedBuilder } = require('discord.js');

const HELP_ENTRIES = Object.freeze([
  { command: '/ping', description: 'Check whether Zarts is online.', permission: 'public' },
  { command: '/help', description: 'Show commands available to your Chapter role.', permission: 'public' },
  { command: '/orduhistory [member]', description: 'View your own or another member’s Chapter profile.', permission: 'public' },
  { command: '/aar-panel', description: 'Publish the AAR and Hunt submission panel.', permission: 'panels' },
  { command: '/neophyte-trials-panel', description: 'Publish the Neophyte Trials panel.', permission: 'panels' },
  { command: '/advanced-trials-panel', description: 'Publish the Advanced Trials panel.', permission: 'panels' },
  { command: '/officer-trials-panel', description: 'Publish the separate Officer Trials panel.', permission: 'panels' },
  { command: '/aarpoint add|deduct', description: 'Adjust a member’s AAR Points with a recorded reason.', permission: 'points' },
  { command: '/promotion main|officer|auxiliary', description: 'Promote a member after checking the relevant progression requirements.', permission: 'promotion' },
  { command: '/double-aarpoints start|stop', description: 'Start or stop a timed Double AAR Points event.', permission: 'doubleAar' },
  { command: '/honor give|remove|list|history', description: 'Manage Honor awards and view Honor history.', permission: 'honorAwards' },
  { command: '/honor rename|layout', description: 'Change Honor display names and layout.', permission: 'honorSettings' },
  { command: '/hunt-reward resolve', description: 'Resolve a Hunt reward role discrepancy after manual review.', permission: 'huntRewardResolution' },
  { command: '/auditlog view|cleanup', description: 'Download the audit history or preview and confirm 30-day cleanup.', permission: 'audit' }
]);

function permissionChecks(policy) {
  return {
    public: () => true,
    panels: policy.canManagePanels,
    points: policy.canManagePoints,
    promotion: policy.canPromote,
    doubleAar: policy.canActivateDoubleAar,
    honorAwards: policy.canManageHonorAwards,
    honorSettings: policy.canManageHonorSettings,
    huntRewardResolution: policy.canResolveHuntRewardConflict,
    audit: policy.canManageAudit
  };
}

function getHelpEntries(member, policy) {
  const checks = permissionChecks(policy);
  return HELP_ENTRIES.filter(entry => checks[entry.permission]?.(member));
}

function buildHelpEmbed(member, policy) {
  const entries = getHelpEntries(member, policy);
  const embed = new EmbedBuilder()
    .setTitle('Zarts — White Scars Chapter Bot')
    .setDescription('Commands available to your current Chapter permissions.')
    .addFields({
      name: 'Available Commands',
      value: entries.map(entry => `**${entry.command}** — ${entry.description}`).join('\n').slice(0, 1024)
    });

  if (entries.some(entry => entry.command === '/aar-panel')) {
    embed.addFields({
      name: 'AAR and Hunts',
      value: 'Members submit through the AAR panel. Hunts appear in the same panel when the approved challenge catalogue is configured.'
    });
  }

  return embed;
}

module.exports = { HELP_ENTRIES, getHelpEntries, buildHelpEmbed };
