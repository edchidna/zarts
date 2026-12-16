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
  'hunt-reward': 'huntRewardResolution',
  honor: 'honorAwards',
  auditlog: 'audit'
});

function resolvePermissionKey(interaction) {
  const command = interaction.commandName;
  if (command === 'honor') {
    const subcommand = interaction.options.getSubcommand(false);
    if (['rename', 'layout'].includes(subcommand)) return 'honorSettings';
    if (subcommand === 'list') return 'honorList';
    if (subcommand === 'history') return 'honorAwards';
    return 'honorAwards';
  }
  return COMMAND_POLICY[command] || 'deny';
}

function isCommandAllowed(interaction, policy) {
  const key = resolvePermissionKey(interaction);
  if (key === 'public') return true;
  if (!interaction.member || !interaction.guild) return false;

  if (interaction.commandName === 'honor') {
    const subcommand = interaction.options.getSubcommand(false);

    // Reclusiam membership is a strict permission cap, even if the member
    // also holds a higher Chapter office: give Purity Seal only.
    if (policy.canGivePuritySeal(interaction.member)) {
      return subcommand === 'give' &&
        interaction.options.getString('honor') === 'honor_2';
    }

    if (subcommand === 'give') {
      return policy.canManageHonorAwards(interaction.member);
    }
    if (['rename', 'layout'].includes(subcommand)) {
      return policy.canManageHonorSettings(interaction.member);
    }
    return policy.canManageHonorAwards(interaction.member);
  }

  const checks = {
    panels: policy.canManagePanels,
    promotion: policy.canPromote,
    points: policy.canManagePoints,
    doubleAar: policy.canActivateDoubleAar,
    honorAwards: policy.canManageHonorAwards,
    honorList: policy.canViewHonorList,
    honorHistoryOther: policy.canViewOtherHonorHistory,
    honorSettings: policy.canManageHonorSettings,
    audit: policy.canManageAudit,
    huntRewardResolution: policy.canResolveHuntRewardConflict
  };

  return checks[key] ? checks[key](interaction.member) : false;
}

module.exports = { COMMAND_POLICY, resolvePermissionKey, isCommandAllowed };
