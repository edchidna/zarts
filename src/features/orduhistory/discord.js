'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const { MessageFlags } = require('discord.js');

const { getMemberAarPoints } = require('../../database/repositories/points');
const { getMemberHonorDisplayLayout } = require('../../database/repositories/honors');
const {
  getMemberProfile,
  getMemberResourceTotals
} = require('../../database/repositories/profile');
const { MAIN_RANKS, OFFICER_RANKS, AUXILIARY_DEPARTMENTS } = require('../ranks/ranks');
const { createOrduHistoryCard } = require('./card');

function getRankName(rankKey, ranks, fallback = null) {
  return ranks.find(rank => rank.key === rankKey)?.name || fallback;
}

function hasRole(member, roleId) {
  return Boolean(roleId && member?.roles?.cache?.has(roleId));
}

function resolveOrduHistoryRanks(profile, member = null, config = {}) {
  const mainRank = getRankName(profile.main_rank_key, MAIN_RANKS, 'Neophyte');
  const officerRank = getRankName(profile.officer_rank_key, OFFICER_RANKS);
  const auxiliaryRanks = AUXILIARY_DEPARTMENTS[profile.auxiliary_department_key] || [];
  const auxiliaryRank = getRankName(profile.auxiliary_rank_key, auxiliaryRanks);

  const officerRoleRanks = [
    [config.roles?.greatKhan, 'Great Khan'],
    [config.rankRoles?.officerKhan, 'Khan'],
    [config.rankRoles?.officerLieutenant, 'Lieutenant'],
    [config.rankRoles?.officerVeteranSergeant, 'Veteran Sergeant'],
    [config.rankRoles?.officerSergeant, 'Sergeant']
  ];
  const mainRoleRanks = [
    [config.rankRoles?.sternguardVeteran, 'Sternguard Veteran'],
    [config.rankRoles?.bladeguardVeteran, 'Bladeguard Veteran'],
    [config.rankRoles?.veteran, 'Veteran'],
    [config.rankRoles?.provenWarrior, 'Proven Warrior'],
    [config.rankRoles?.battleBrother, 'Battle-Brother'],
    [config.rankRoles?.scout, 'Scout'],
    [config.rankRoles?.neophyte, 'Neophyte']
  ];
  const auxiliaryRoleRanks = [
    ...Object.entries(config.auxiliaryRoles || {}).flatMap(([departmentKey, roleMap]) =>
      (AUXILIARY_DEPARTMENTS[departmentKey] || []).map(rank => [
        roleMap?.[rank.roleConfigKey],
        rank.name
      ])
    )
  ];

  const roleOfficerRank = officerRoleRanks.find(([roleId]) => hasRole(member, roleId))?.[1] || null;
  const roleMainRank = mainRoleRanks.find(([roleId]) => hasRole(member, roleId))?.[1] || null;
  const roleAuxiliaryRank = auxiliaryRoleRanks.find(([roleId]) => hasRole(member, roleId))?.[1] || null;

  return {
    rankLine1: roleOfficerRank || officerRank || roleMainRank || mainRank,
    rankLine2: roleAuxiliaryRank || auxiliaryRank || ''
  };
}

function getBrotherhoodDisplayName(member, config) {
  const labels = [
    ['firefist', 'Firefist Brotherhood'],
    ['eagle', 'Eagle Brotherhood'],
    ['windspeaker', 'Windspeaker Brotherhood'],
    ['spearpoint', 'Spearpoint Brotherhood']
  ];
  const mainAffiliations = labels
    .filter(([key]) => config.brotherhoodRoles?.[key] && member.roles.cache.has(config.brotherhoodRoles[key]))
    .map(([, label]) => label);

  const auxiliaryLabels = [
    ['techmarines', 'Brotherhood of the Forge'],
    ['chaplains', 'Reclusiam of the Storm'],
    ['stormseers', 'Brotherhood of the Storm'],
    ['emchis', 'Apothecarion of the Khan']
  ];
  const auxiliaryAffiliations = auxiliaryLabels
    .filter(([key]) => config.auxiliaryAffiliationRoles?.[key] && member.roles.cache.has(config.auxiliaryAffiliationRoles[key]))
    .map(([, label]) => label);

  const affiliations = [...mainAffiliations, ...auxiliaryAffiliations];
  return affiliations.length > 0 ? affiliations.join(' / ') : '—';
}

async function buildOrduHistoryCardForMember(member, config) {
  const [profile, points, resources, honorLayout] = await Promise.all([
    getMemberProfile(member.id),
    getMemberAarPoints(member.id),
    getMemberResourceTotals(member.id),
    getMemberHonorDisplayLayout(member.id)
  ]);

  if (!profile) throw new Error('No active Chapter member record was found.');

  const ranks = resolveOrduHistoryRanks(profile, member, config);
  const card = await createOrduHistoryCard({
    displayName: member.displayName || member.user.username,
    ...ranks,
    brotherhoodName: getBrotherhoodDisplayName(member, config),
    avatarUrl: member.user.displayAvatarURL({ extension: 'png', size: 256 }),
    aarPoints: points,
    geneSeedTotal: resources.geneSeed,
    armouryDataTotal: resources.armouryData,
    honorLayout
  });

  return card;
}

function registerOrduHistoryCommand(client, config) {
  registerInteractionHandler(client, async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'orduhistory') return;

    try {
      if (!interaction.guild) {
        await interaction.reply({
          content: 'OrduHistory is only available inside the Chapter server.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const target = interaction.options.getUser('member', false) || interaction.user;
      if (target.bot) {
        await interaction.reply({
          content: 'OrduHistory is available for Chapter members, not bot accounts.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      await interaction.deferReply();
      const member = await interaction.guild.members.fetch(target.id);
      const card = await buildOrduHistoryCardForMember(member, config);

      await interaction.editReply({
        files: [{ attachment: card, name: 'ordu-history.png' }],
        allowedMentions: { parse: [] }
      });
    } catch (error) {
      console.error('OrduHistory card generation failed:', error);
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply({
          content: 'OrduHistory could not be generated. Please try again later.'
        }).catch(() => {});
      } else {
        await interaction.reply({
          content: 'OrduHistory could not be generated. Please try again later.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = {
  registerOrduHistoryCommand,
  resolveOrduHistoryRanks,
  getBrotherhoodDisplayName,
  buildOrduHistoryCardForMember
};
