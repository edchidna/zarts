'use strict';

const { ensureMember } = require('../../database/repositories/members');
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

function resolveOrduHistoryRanks(profile) {
  const mainRank = getRankName(profile.main_rank_key, MAIN_RANKS, 'Neophyte');
  const officerRank = getRankName(profile.officer_rank_key, OFFICER_RANKS);
  const auxiliaryRanks = AUXILIARY_DEPARTMENTS[profile.auxiliary_department_key] || [];
  const auxiliaryRank = getRankName(profile.auxiliary_rank_key, auxiliaryRanks);

  return {
    rankLine1: officerRank || mainRank,
    rankLine2: auxiliaryRank || ''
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
  await ensureMember(
    member.id,
    member.guild.id,
    member.joinedAt?.toISOString() || null
  );

  const [profile, points, resources, honorLayout] = await Promise.all([
    getMemberProfile(member.id),
    getMemberAarPoints(member.id),
    getMemberResourceTotals(member.id),
    getMemberHonorDisplayLayout(member.id)
  ]);

  if (!profile) throw new Error('No active Chapter member record was found.');

  const ranks = resolveOrduHistoryRanks(profile);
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
  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'orduhistory') return;

    try {
      if (!interaction.guild) {
        await interaction.reply({
          content: 'OrduHistory is only available inside the Chapter server.',
          ephemeral: true
        });
        return;
      }

      const target = interaction.options.getUser('member', false) || interaction.user;
      if (target.bot) {
        await interaction.reply({
          content: 'OrduHistory is available for Chapter members, not bot accounts.',
          ephemeral: true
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
          ephemeral: true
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
