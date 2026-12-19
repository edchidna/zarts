'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const { MessageFlags } = require('discord.js');

const { promoteMember } = require('../../database/repositories/promotions');
const {
  checkPromotionEligibility,
  checkAuxiliaryPromotionEligibility
} = require('../trials/eligibility');
const {
  MAIN_RANKS,
  OFFICER_RANKS,
  AUXILIARY_DEPARTMENTS,
  getRankRoleId,
  getOfficerRank,
  getAuxiliaryRank
} = require('../ranks/ranks');
const { syncPendingRankRoles } = require('../ranks/role-sync');
const { publishPromotionDecree } = require('./decree');
const { updatePromotionNickname } = require('./nickname');
const { denyInteraction } = require('../../permissions/denial');
const { isCommandAllowed } = require('../../permissions/command-permissions');

const BROTHERHOODS = Object.freeze({
  firefist: 'Firefist Brotherhood',
  eagle: 'Eagle Brotherhood',
  windspeaker: 'Windspeaker Brotherhood',
  spearpoint: 'Spearpoint Brotherhood'
});

const BROTHERHOODS_BY_RANK = Object.freeze({
  main: Object.freeze({
    battle_brother: ['firefist', 'eagle'],
    veteran: ['firefist', 'eagle'],
    bladeguard_veteran: ['spearpoint'],
    sternguard_veteran: ['spearpoint']
  }),
  officer: Object.freeze({
    sergeant: ['firefist', 'eagle', 'windspeaker'],
    veteran_sergeant: ['firefist', 'eagle', 'windspeaker', 'spearpoint'],
    lieutenant: ['firefist', 'eagle', 'windspeaker', 'spearpoint'],
    khan: ['firefist', 'eagle', 'windspeaker', 'spearpoint']
  })
});

const AUXILIARY_AFFILIATIONS = Object.freeze({
  techmarines: Object.freeze({
    key: 'brotherhood_of_the_forge',
    name: 'Brotherhood of the Forge'
  }),
  chaplains: Object.freeze({
    key: 'reclusiam_of_the_storm',
    name: 'Reclusiam of the Storm'
  }),
  stormseers: Object.freeze({
    key: 'brotherhood_of_the_storm',
    name: 'Brotherhood of the Storm'
  }),
  emchis: Object.freeze({
    key: 'apothecarion_of_the_khan',
    name: 'Apothecarion of the Khan'
  })
});

function getPermittedBrotherhoods(category, rankKey) {
  return (BROTHERHOODS_BY_RANK[category]?.[rankKey] || [])
    .map(key => ({ key, name: BROTHERHOODS[key] }));
}

function getPermittedAuxiliaryAffiliation(departmentKey) {
  return AUXILIARY_AFFILIATIONS[departmentKey] || null;
}

function getRankName(category, rankKey, departmentKey = null) {
  const ranks = category === 'main'
    ? MAIN_RANKS
    : category === 'officer'
      ? OFFICER_RANKS
      : (AUXILIARY_DEPARTMENTS[departmentKey] || []);
  return ranks.find(rank => rank.key === rankKey)?.name || null;
}

function hasMemberRole(member, roleId) {
  return Boolean(roleId && member?.roles?.cache?.has(roleId));
}

function getAuxiliaryBrotherhoodRemovalRoleId(member, config, departmentKey, rankKey) {
  const departmentRanks = AUXILIARY_DEPARTMENTS[departmentKey] || [];
  const isTopTwoRanks = departmentRanks.slice(0, 2).some(rank => rank.key === rankKey);
  if (!isTopTwoRanks) return null;

  return ['firefist', 'eagle']
    .map(key => config.brotherhoodRoles?.[key] || null)
    .find(roleId => hasMemberRole(member, roleId)) || null;
}

function getAuxiliaryPromotionRemovalRoleId(member, config, departmentKey, rankKey, currentRank) {
  if (currentRank === 'none') return config.rankRoles?.battleBrother || null;
  return getAuxiliaryBrotherhoodRemovalRoleId(member, config, departmentKey, rankKey);
}

function getSergeantPromotionRoleChanges(member, config, currentMainRank) {
  const previousRoleId = getPromotionRoleId(config, 'main', null, currentMainRank) ||
    config.rankRoles?.battleBrother || null;
  const battleBrotherRoleId = config.rankRoles?.battleBrother || null;
  const removeRoleId = currentMainRank !== 'battle_brother' &&
    hasMemberRole(member, battleBrotherRoleId)
    ? battleBrotherRoleId
    : null;
  return { previousRoleId, removeRoleId };
}

function getHighestOfficerRankName(member, config) {
  return [...OFFICER_RANKS].reverse().find(rank =>
    hasMemberRole(member, config.rankRoles?.[rank.roleConfigKey])
  )?.name || null;
}

function getHighestAuxiliaryRankName(member, config) {
  const matches = Object.entries(AUXILIARY_DEPARTMENTS).map(([departmentKey, ranks]) => {
    const rank = ranks.find(item =>
      hasMemberRole(member, config.auxiliaryRoles?.[departmentKey]?.[item.roleConfigKey])
    );
    return rank ? rank.name : null;
  }).filter(Boolean);

  // Auxiliary departments are separate; never invent precedence between departments.
  return matches.length === 1 ? matches[0] : null;
}

function getSignerRank(member, config) {
  if (hasMemberRole(member, config.roles?.greatKhan)) return 'Great Khan';

  // Prefer the signer's actual Chapter rank over permission/authority roles.
  const officerRank = getHighestOfficerRankName(member, config);
  if (officerRank) return officerRank;

  const auxiliaryRank = getHighestAuxiliaryRankName(member, config);
  if (auxiliaryRank) return auxiliaryRank;

  const ncoRank = [...OFFICER_RANKS].slice(0, 2).reverse().find(rank =>
    hasMemberRole(member, config.rankRoles?.[rank.roleConfigKey])
  )?.name || null;
  if (ncoRank) return ncoRank;

  const authorityHierarchy = [
    { roleId: config.roles?.administrator, fallback: 'Administrator' },
    { roleId: config.roles?.highOfficer, fallback: 'High Officer' },
    { roleId: config.roles?.auxiliaryOfficer, fallback: 'Auxiliary Officer' },
    { roleId: config.roles?.nco, fallback: 'NCO' }
  ];
  return authorityHierarchy.find(item => hasMemberRole(member, item.roleId))?.fallback || null;
}

function filterChoices(choices, focusedValue) {
  const query = String(focusedValue || '').trim().toLowerCase();
  return choices
    .filter(choice => !query || choice.name.toLowerCase().includes(query))
    .slice(0, 25)
    .map(choice => ({ name: choice.name, value: choice.value }));
}

async function handlePromotionAutocomplete(interaction, config, permissionPolicy) {
  if (!interaction.guild) {
    await interaction.respond([]);
    return;
  }

  const actor = await interaction.guild.members.fetch(interaction.user.id);
  if (!permissionPolicy.canPromote(actor)) {
    await interaction.respond([]);
    return;
  }

  const focused = interaction.options.getFocused(true);
  const category = interaction.options.getSubcommand();
  const choices = [];

  if (focused.name === 'brotherhood' && (category === 'main' || category === 'officer')) {
    const rankKey = interaction.options.getString('rank');
    choices.push(...getPermittedBrotherhoods(category, rankKey).map(item => ({
      name: item.name,
      value: item.key
    })));
  } else if (focused.name === 'rank' && category === 'auxiliary') {
    const departmentKey = interaction.options.getString('department');
    choices.push(...(AUXILIARY_DEPARTMENTS[departmentKey] || []).map(rank => ({
      name: rank.name,
      value: rank.key
    })));
  } else if (focused.name === 'affiliation' && category === 'auxiliary') {
    const departmentKey = interaction.options.getString('department');
    const affiliation = getPermittedAuxiliaryAffiliation(departmentKey);
    if (affiliation) choices.push({ name: affiliation.name, value: affiliation.key });
  }

  await interaction.respond(filterChoices(choices, focused.value));
}

function getPromotionRoleId(config, category, departmentKey, rankKey) {
  if (category === 'main') {
    return getRankRoleId(config, rankKey);
  }
  if (category === 'officer') {
    const rank = getOfficerRank(rankKey);
    return rank ? config.rankRoles?.[rank.roleConfigKey] || null : null;
  }
  if (category === 'auxiliary') {
    const rank = getAuxiliaryRank(departmentKey, rankKey);
    return rank
      ? config.auxiliaryRoles?.[departmentKey]?.[rank.roleConfigKey] || null
      : null;
  }
  return null;
}

function getPreviousRoleId(config, category, departmentKey, currentRank) {
  if (!currentRank || currentRank === 'none') return null;
  return getPromotionRoleId(config, category, departmentKey, currentRank);
}

function formatEligibilityFailure(eligibility) {
  return [
    '**Promotion eligibility not met.**',
    'Required rank: ' + (eligibility.requiredRank || '—'),
    'Current rank: ' + (eligibility.currentRank || '—'),
    'Required AAR Points: ' + (eligibility.requiredPoints ?? '—'),
    'Current AAR Points: ' + (eligibility.currentPoints ?? '—'),
    eligibility.reason || ''
  ].filter(Boolean).join('\n');
}

function registerPromotionCommands(client, config, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    if (interaction.isAutocomplete()) {
      if (interaction.commandName !== 'promotion') return;
      try {
        await handlePromotionAutocomplete(interaction, config, permissionPolicy);
      } catch (error) {
        console.error('Promotion autocomplete failed:', error);
        await interaction.respond([]).catch(() => {});
      }
      return;
    }

    if (!interaction.isChatInputCommand() || interaction.commandName !== 'promotion') return;

    try {
      if (!isCommandAllowed(interaction, permissionPolicy)) {
        await denyInteraction(interaction);
        return;
      }

      // Acknowledge before Discord or database fetches can exceed Discord's 3-second window.
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      if (!interaction.guild) {
        await interaction.editReply({
          content: 'Promotions can only be managed inside the Chapter server.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const category = interaction.options.getSubcommand();
      const targetUser = interaction.options.getUser('member', true);
      if (targetUser.bot) {
        await interaction.editReply({
          content: 'Bot accounts cannot receive Chapter promotions.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const target = await interaction.guild.members.fetch({ user: targetUser.id, force: true });
      const actor = await interaction.guild.members.fetch(interaction.user.id);
      const actorRankName = getSignerRank(actor, config);
      if (!actorRankName) {
        await interaction.editReply({
          content: 'Your Chapter rank could not be verified for the promotion signature.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const rankKey = interaction.options.getString('rank', true);
      const departmentKey = category === 'auxiliary'
        ? interaction.options.getString('department', true)
        : null;
      const rankName = getRankName(category, rankKey, departmentKey);
      if (!rankName) {
        await interaction.editReply({
          content: 'The selected rank is not valid for this promotion category.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      let affiliationKey;
      let affiliationName;
      let additionalRoleId;

      if (category === 'auxiliary') {
        const affiliation = getPermittedAuxiliaryAffiliation(departmentKey);
        const selectedAffiliation = interaction.options.getString('affiliation', true);
        if (!affiliation || selectedAffiliation !== affiliation.key) {
          await interaction.editReply({
            content: 'Select the Auxiliary affiliation assigned to the chosen department.',
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        affiliationKey = affiliation.key;
        affiliationName = affiliation.name;
        additionalRoleId = config.auxiliaryAffiliationRoles?.[departmentKey] || null;
      } else {
        const permitted = getPermittedBrotherhoods(category, rankKey);
        const selectedBrotherhood = interaction.options.getString('brotherhood', true);
        const selected = permitted.find(item => item.key === selectedBrotherhood);
        if (!selected) {
          await interaction.editReply({
            content: 'That Brotherhood is not available for the selected rank.',
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        affiliationKey = selected.key;
        affiliationName = selected.name;
        additionalRoleId = config.brotherhoodRoles?.[selected.key] || null;
      }

      if (!additionalRoleId) {
        await interaction.editReply({
          content: 'The selected affiliation role is not configured yet. No promotion has been recorded.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const roleContext = {
        rankRoles: config.rankRoles,
        auxiliaryRoles: config.auxiliaryRoles,
        auxiliaryAffiliationRoles: config.auxiliaryAffiliationRoles,
        memberRoleIds: [...target.roles.cache.keys()]
      };
      const eligibility = category === 'auxiliary'
        ? await checkAuxiliaryPromotionEligibility(target.id, departmentKey, rankKey, roleContext)
        : await checkPromotionEligibility(target.id, rankKey, roleContext);

      if (!eligibility.eligible) {
        await interaction.editReply({
          content: formatEligibilityFailure(eligibility),
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const roleId = getPromotionRoleId(config, category, departmentKey, rankKey);
      if (!roleId) {
        await interaction.editReply({
          content: 'The selected rank role is not configured. No promotion has been recorded.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const sergeantRoleChanges = category === 'officer' && rankKey === 'sergeant'
        ? getSergeantPromotionRoleChanges(target, config, eligibility.currentRank)
        : null;
      const previousRoleId = sergeantRoleChanges
        ? sergeantRoleChanges.previousRoleId
        : getPreviousRoleId(config, category, departmentKey, eligibility.currentRank);
      const removeRoleId = sergeantRoleChanges
        ? sergeantRoleChanges.removeRoleId
        : category === 'main' && rankKey === 'battle_brother'
          ? config.brotherhoodRoles?.windspeaker || null
          : category === 'main' && rankKey === 'veteran'
            ? config.rankRoles?.battleBrother || null
            : category === 'auxiliary'
              ? getAuxiliaryPromotionRemovalRoleId(
                target, config, departmentKey, rankKey, eligibility.currentRank
              )
              : null;
      const reason = interaction.options.getString('reason', false)?.trim() || null;

      const result = await promoteMember({
        userId: target.id,
        newRankKey: rankKey,
        currentRankKey: category === 'officer' && rankKey === 'sergeant'
          ? 'none'
          : eligibility.currentRank,
        currentDepartmentKey: eligibility.currentDepartmentKey,
        actorUserId: interaction.user.id,
        actorRankName,
        reason,
        category,
        departmentKey,
        roleId,
        previousRoleId,
        additionalRoleId,
        removeRoleId,
        affiliationKey,
        affiliationName,
        rankName
      });

      if (result.status !== 'promoted') {
        const messages = {
          member_not_found: 'The selected member does not have an active Chapter record.',
          different_auxiliary_department: 'A member cannot be promoted into a different Auxiliary Department.',
          unchanged: 'The member already holds that rank.'
        };
        await interaction.editReply({
          content: messages[result.status] || 'The promotion could not be recorded.',
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      const roleResults = await syncPendingRankRoles(
        client,
        config.discord.guildId,
        target.id
      ).catch(error => {
        console.error('Immediate promotion role synchronization failed:', error);
        return [{ status: 'failed', error: error.message }];
      });
      const storedRankKey = category === 'main'
        ? rankKey
        : category === 'officer'
          ? 'officer:' + rankKey
          : 'auxiliary:' + departmentKey + ':' + rankKey;
      const roleResult = roleResults.find(item => item.rankKey === storedRankKey);
      let roleFailed = !roleResult || roleResult.status !== 'granted';
      let refreshedTarget = null;
      try {
        refreshedTarget = await interaction.guild.members.fetch({
          user: target.id,
          force: true
        });
        roleFailed =
          !refreshedTarget.roles.cache.has(roleId) ||
          !refreshedTarget.roles.cache.has(additionalRoleId) ||
          Boolean(previousRoleId && refreshedTarget.roles.cache.has(previousRoleId)) ||
          Boolean(removeRoleId && refreshedTarget.roles.cache.has(removeRoleId));
      } catch (error) {
        roleFailed = true;
        console.error('Could not verify both promotion roles after synchronization:', error);
      }

      let nicknameResult = { status: 'not_attempted' };
      if (!roleFailed && refreshedTarget) {
        try {
          nicknameResult = await updatePromotionNickname(refreshedTarget, config);
        } catch (error) {
          nicknameResult = { status: 'failed', error };
        }
        if (nicknameResult.status === 'failed') {
          console.error('Promotion succeeded, but the member nickname could not be updated:', nicknameResult.error);
        }
      }

      // Publish the approved decree even if Discord role assignment failed.
      // The officer is privately told when manual role assignment is required.
      const decreeResult = result.decreeId
        ? await publishPromotionDecree(client, config, result.decreeId)
        : { status: 'not_created' };

      const response = [
        'Promotion recorded for <@' + target.id + '>.',
        '**New rank:** ' + rankName,
        '**Affiliation:** ' + affiliationName,
        '**Signed by:** ' + actorRankName + ' <@' + actor.id + '>',
        roleFailed
          ? '**Role assignment:** one or more role changes failed. The decree was still processed; manually assign the missing role if the retry does not succeed.'
          : '**Role assignment:** completed.',
        nicknameResult.status === 'updated'
          ? '**Nickname:** updated to `' + nicknameResult.nickname + '`.'
          : nicknameResult.status === 'unchanged'
            ? '**Nickname:** already correct.'
            : nicknameResult.status === 'multiple_front_titles'
              ? '**Nickname:** not changed because multiple front-title roles are present. An officer must resolve this manually.'
              : nicknameResult.status === 'too_long'
                ? '**Nickname:** not changed because the formatted name exceeds Discord\'s 32-character limit. Please shorten the personal name or update it manually.'
                : nicknameResult.status === 'empty_name'
                  ? '**Nickname:** not changed because no personal name remained after removing existing titles.'
                  : nicknameResult.status === 'failed'
                    ? '**Nickname:** could not be updated. The promotion succeeded; please update the nickname manually.'
                    : nicknameResult.status === 'not_attempted'
                      ? '**Nickname:** not changed because the promotion role changes could not be verified.'
                      : '**Nickname:** not changed because the member display name could not be read.',
        decreeResult.status === 'published'
          ? '**Promotion decree:** published in <#' + config.channels.promotion + '>.'
          : decreeResult.status === 'not_created'
            ? '**Promotion decree:** no decree record was created. Please report this to Chapter Command.'
            : decreeResult.status === 'pending_template'
              ? '**Promotion decree:** waiting for the exact approved promotion text to be configured.'
              : '**Promotion decree:** publication is pending retry; the promotion record is saved.'
      ];

      await interaction.editReply({
        content: response.join('\n'),
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] }
      });
    } catch (error) {
      console.error('Promotion command failed:', error);
      if (interaction.deferred && !interaction.replied) {
        await interaction.editReply({
          content: 'The promotion could not be completed. Check the bot logs before retrying.',
          allowedMentions: { parse: [] }
        }).catch(() => {});
      } else if (!interaction.replied) {
        await interaction.reply({
          content: 'The promotion could not be completed. No success was reported.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = {
  registerPromotionCommands,
  getPermittedBrotherhoods,
  getPermittedAuxiliaryAffiliation,
  getRankName,
  getSignerRank,
  getPromotionRoleId,
  getPreviousRoleId,
  getAuxiliaryBrotherhoodRemovalRoleId,
  getAuxiliaryPromotionRemovalRoleId,
  getSergeantPromotionRoleChanges,
  handlePromotionAutocomplete,
  BROTHERHOODS,
  AUXILIARY_AFFILIATIONS
};
