'use strict';

const COMMAND_POLICY = Object.freeze({
  ping: 'public',
  help: 'public',
  orduhistory: 'public',
  aar: 'public',
  'aar-panel': 'panels',
  'neophyte-trials-panel': 'panels',
  'advanced-trials-panel': 'panels',
  promotion: 'promotion',
  aarpoint: 'points',
  'double-aarpoints': 'doubleAar',
  honor: 'honorAwards',
  auditlog: 'audit'
});

function resolvePermissionKey(interaction) {
  const command = interaction.commandName;
  if (command === 'honor') {
    const subcommand = interaction.options.getSubcommand(false);
    if (['rename', 'layout'].includes(subcommand)) return 'honorSettings';
    if (subcommand === 'list') return 'honorList';
    if (subcommand === 'history') {
      const target = interaction.options.getUser('member', false);
      return target && target.id !== interaction.user.id ? 'honorHistoryOther' : 'public';
    }
    return 'honorAwards';
  }
  return COMMAND_POLICY[command] || 'deny';
}

function isCommandAllowed(interaction, policy) {
  const key = resolvePermissionKey(interaction);
  if (key === 'public') return true;
  if (!interaction.member || !interaction.guild) return false;

  const checks = {
    panels: policy.canManagePanels,
    promotion: policy.canPromote,
    points: policy.canManagePoints,
    doubleAar: policy.canActivateDoubleAar,
    honorAwards: policy.canManageHonorAwards,
    honorList: policy.canViewHonorList,
    honorHistoryOther: policy.canViewOtherHonorHistory,
    honorSettings: policy.canManageHonorSettings,
    audit: policy.canManageAudit
  };

  return checks[key] ? checks[key](interaction.member) : false;
}

module.exports = { COMMAND_POLICY, resolvePermissionKey, isCommandAllowed };
