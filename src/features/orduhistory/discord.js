'use strict';

const { EmbedBuilder } = require('discord.js');
const { ensureMember } = require('../../database/repositories/members');
const { getMemberAarPoints } = require('../../database/repositories/points');
const { getMemberHonorHistory } = require('../../database/repositories/honors');
const { getPromotionHistory } = require('../../database/repositories/promotions');
const {
  getMemberProfile,
  getMemberResourceTotals
} = require('../../database/repositories/profile');
const { MAIN_RANKS, OFFICER_RANKS, AUXILIARY_DEPARTMENTS } = require('../ranks/ranks');

function displayRank(rankKey, ranks) {
  return ranks.find(rank => rank.key === rankKey)?.name || 'Neophyte';
}

function auxiliaryRankName(departmentKey, rankKey) {
  const ranks = AUXILIARY_DEPARTMENTS[departmentKey] || [];
  return ranks.find(rank => rank.key === rankKey)?.name || null;
}

function buildOrduHistoryEmbed({ user, profile, points, resources, honors, promotions }) {
  const mainRank = displayRank(profile.main_rank_key, MAIN_RANKS);
  const auxiliaryRank = profile.auxiliary_department_key
    ? auxiliaryRankName(profile.auxiliary_department_key, profile.auxiliary_rank_key)
    : null;
  const officerRank = displayRank(profile.officer_rank_key, OFFICER_RANKS);

  const embed = new EmbedBuilder()
    .setTitle(`OrduHistory — ${user.displayName || user.username}`)
    .setThumbnail(user.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: 'Main Chapter Rank', value: mainRank, inline: true },
      { name: 'AAR Points', value: Number(points.toFixed(2)).toString(), inline: true },
      {
        name: 'Resources',
        value: `Gene Seed: ${resources.geneSeed}\nArmoury Data: ${resources.armouryData}`,
        inline: true
      }
    );

  if (auxiliaryRank) {
    const departmentNames = {
      techmarines: 'Techmarines',
      chaplains: 'Chaplains',
      stormseers: 'Stormseers',
      emchis: 'Emchis'
    };
    embed.addFields({
      name: departmentNames[profile.auxiliary_department_key] || 'Auxiliary Department',
      value: auxiliaryRank,
      inline: true
    });
  }

  if (profile.officer_rank_key) {
    embed.addFields({
      name: 'Officer Rank',
      value: officerRank,
      inline: true
    });
  }

  const activeHonors = honors.filter(item => Number(item.active) === 1);
  embed.addFields({
    name: 'Honors',
    value: activeHonors.length
      ? activeHonors.map(item => item.display_name?.trim() || item.honor_key).join('\n')
      : 'No active Honors.',
    inline: false
  });

  if (promotions.length) {
    embed.addFields({
      name: 'Recent Promotions',
      value: promotions.slice(0, 5).map(item =>
        `${item.previous_rank_key} → ${item.new_rank_key} (${item.created_at})`
      ).join('\n'),
      inline: false
    });
  }

  return embed;
}

function registerOrduHistoryCommand(client) {
  client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== 'orduhistory') return;

    try {
      const target = interaction.options.getUser('member', false) || interaction.user;
      if (target.bot) {
        await interaction.reply({
          content: 'OrduHistory is available for Chapter members, not bot accounts.',
          ephemeral: true
        });
        return;
      }

      const member = await interaction.guild.members.fetch(target.id);
      await ensureMember(
        member.id,
        interaction.guild.id,
        member.joinedAt?.toISOString() || null
      );

      const [profile, points, resources, honors, promotions] = await Promise.all([
        getMemberProfile(target.id),
        getMemberAarPoints(target.id),
        getMemberResourceTotals(target.id),
        getMemberHonorHistory(target.id),
        getPromotionHistory(target.id)
      ]);

      if (!profile) {
        await interaction.reply({
          content: 'No active Chapter record was found for this member.',
          ephemeral: true
        });
        return;
      }

      const embed = buildOrduHistoryEmbed({
        user: member.user,
        profile,
        points,
        resources,
        honors,
        promotions
      });

      await interaction.reply({ embeds: [embed] });
    } catch (error) {
      console.error('OrduHistory command failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'OrduHistory could not be generated. Please try again later.',
          ephemeral: true
        }).catch(() => {});
      }
    }
  });
}

module.exports = { registerOrduHistoryCommand, buildOrduHistoryEmbed };
