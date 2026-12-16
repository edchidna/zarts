'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const {
  MessageFlags,
  AttachmentBuilder,
  ActionRowBuilder,
  EmbedBuilder,
  FileUploadBuilder,
  LabelBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder
} = require('discord.js');

const { HUNT_CHALLENGES } = require('./catalogue');
const {
  createHuntSubmission,
  attachHuntReviewReferences,
  updateHuntEvidenceArchive
} = require('../../database/repositories/hunts');
const { ensureMemberFromDiscord } = require('../ranks/bootstrap');
const { captureDoubleAarEligibility } = require('../../database/repositories/double-aar');
const {
  calculateOperationsPoints,
  calculateStratagemsPoints,
  calculateSiegePoints,
  calculatePvpPoints
} = require('../aar/scoring');
const { prepareEvidenceFiles } = require('../aar/evidence');
const { buildHuntReviewCard } = require('../../discord/review-cards');
const { fetchReviewEvidenceAttachments } = require('../../discord/review-evidence');
const { alertNco } = require('./rewards');

function getConfiguredChallenges() {
  return HUNT_CHALLENGES.filter(challenge => {
    try {
      validateChallenge(challenge);
      return true;
    } catch (error) {
      console.error('Ignoring invalid Hunt challenge configuration:', error.message);
      return false;
    }
  });
}

function validateChallenge(challenge) {
  if (!/^[a-z0-9_]{2,48}$/.test(challenge.key)) {
    throw new TypeError('Hunt challenge key must use lowercase letters, numbers and underscores.');
  }
  if (!challenge.name || !challenge.description || !Array.isArray(challenge.requirements)) {
    throw new TypeError(`Hunt ${challenge.key} requires a name, description and requirements.`);
  }
  if (!/^\\d{17,20}$/.test(String(challenge.rewardRoleId || ''))) {
    throw new TypeError(`Hunt ${challenge.key} requires a valid reward role ID.`);
  }
  if (!['operations', 'stratagems', 'siege', 'pvp'].includes(challenge.mode)) {
    throw new TypeError(`Hunt ${challenge.key} requires a supported game mode.`);
  }
  if (!challenge.scoring || challenge.scoring.type !== challenge.mode) {
    throw new TypeError(`Hunt ${challenge.key} requires scoring for its game mode.`);
  }
  if (challenge.mode !== 'pvp' && !challenge.scoring.difficulty) {
    throw new TypeError(`Hunt ${challenge.key} requires a fixed game-mode difficulty.`);
  }
  if (challenge.solo && challenge.mode !== 'operations') {
    throw new TypeError('Only an Operations Hunt can be configured as a true solo challenge.');
  }
  if (challenge.operationOptions && (
    challenge.mode !== 'operations' ||
    !Array.isArray(challenge.operationOptions) ||
    challenge.operationOptions.length < 1 ||
    challenge.operationOptions.some(value => typeof value !== 'string')
  )) {
    throw new TypeError('Hunt Operation options must be a non-empty Operations list.');
  }
  if (challenge.gameModeOptions && (
    challenge.mode !== 'pvp' ||
    !Array.isArray(challenge.gameModeOptions) ||
    challenge.gameModeOptions.length < 1 ||
    challenge.gameModeOptions.some(value => typeof value !== 'string')
  )) {
    throw new TypeError('Hunt PVP game-mode options must be a non-empty list.');
  }
  return true;
}

function createHuntMenu() {
  const challenges = getConfiguredChallenges();
  if (challenges.length === 0) return null;

  const menu = new StringSelectMenuBuilder()
    .setCustomId('zarts_hunt_challenge')
    .setPlaceholder('Choose a Hunt challenge')
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(challenges.slice(0, 25).map(challenge => ({
      label: challenge.name.slice(0, 100),
      value: challenge.key,
      description: challenge.description.slice(0, 100)
    })));

  return new ActionRowBuilder().addComponents(menu);
}

function huntSelectField(customId, label, values) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(values.map(value => ({ label: value, value })));
  return new LabelBuilder().setLabel(label).setStringSelectMenuComponent(menu);
}

function huntTextField(customId, label, description, placeholder = 'Enter a positive whole number') {
  const input = new TextInputBuilder()
    .setCustomId(customId)
    .setStyle(TextInputStyle.Short)
    .setMinLength(1)
    .setMaxLength(16)
    .setPlaceholder(placeholder)
    .setRequired(true);
  return new LabelBuilder()
    .setLabel(label)
    .setDescription(description)
    .setTextInputComponent(input);
}

function huntSquadField() {
  const squad = new UserSelectMenuBuilder()
    .setCustomId('hunt_squad')
    .setPlaceholder('Select up to 2 Brotherhood Members')
    .setMinValues(0)
    .setMaxValues(2)
    .setRequired(false);
  return new LabelBuilder()
    .setLabel('Brotherhood Members')
    .setDescription('You are automatically included. Select up to 2 Brotherhood Members.')
    .setUserSelectMenuComponent(squad);
}

function huntEvidenceField() {
  const evidence = new FileUploadBuilder()
    .setCustomId('hunt_evidence')
    .setMinValues(1)
    .setMaxValues(6);
  return new LabelBuilder()
    .setLabel('Evidence Files')
    .setDescription('Upload 1–6 proof files. Maximum 10 MB per file.')
    .setFileUploadComponent(evidence);
}

function createHuntModal(challenge) {
  validateChallenge(challenge);
  const components = [];

  if (challenge.mode === 'operations') {
    components.push(
      huntSelectField(
        'hunt_operation',
        'Operation',
        challenge.operationOptions || [
          'Inferno', 'Decapitation', 'Vox Liberatis', 'Reliquary',
          'Fall of Atreus', 'Ballistic Engine', 'Termination', 'Obelisk',
          'Exfiltration', 'Vortex', 'Reclamation', 'Disruption',
          'Purgation', 'Other / Not Listed'
        ]
      ),
      huntSelectField('hunt_gene_seed', 'Gene Seed', ['Yes', 'No']),
      huntSelectField('hunt_armoury_data', 'Armoury Data', ['0', '1', '2', '3'])
    );
  } else if (challenge.mode === 'stratagems') {
    components.push(
      huntSelectField('hunt_gene_seed', 'Gene Seed', ['Yes', 'No']),
      huntSelectField('hunt_armoury_data', 'Armoury Data', ['0', '1', '2', '3'])
    );
  } else if (challenge.mode === 'siege') {
    components.push(
      huntTextField('hunt_waves_completed', 'Waves Completed', 'Enter the total number of Siege waves completed.')
    );
  } else if (challenge.mode === 'pvp') {
    components.push(
      huntSelectField('hunt_game_mode', 'PVP Game Mode', challenge.gameModeOptions || [
        'Capture and Control', 'Seize Ground', 'Annihilation', 'Helbrute Onslaught'
      ]),
      huntSelectField('hunt_result', 'Match Result', ['Victory', 'Defeat'])
    );
  }

  // A true solo Hunt has no Brotherhood Member selector at all.
  if (!challenge.solo) components.push(huntSquadField());
  components.push(huntEvidenceField());

  if (components.length > 5) {
    throw new RangeError('Hunt modal exceeds Discord’s five-component limit.');
  }

  const modal = new ModalBuilder()
    .setCustomId(`zarts_hunt_submit:${challenge.key}`)
    .setTitle(`${challenge.name.slice(0, 35)} Submission`);
  modal.addLabelComponents(...components);
  return modal;
}

function getHuntSelectValue(fields, customId) {
  return fields.getStringSelectValues(customId)?.[0] || null;
}

function buildHuntDetails(challenge, fields) {
  if (challenge.mode === 'operations') {
    const operation = getHuntSelectValue(fields, 'hunt_operation');
    const geneSeed = getHuntSelectValue(fields, 'hunt_gene_seed');
    const armouryData = Number(getHuntSelectValue(fields, 'hunt_armoury_data'));
    const allowedOperations = challenge.operationOptions || [
      'Inferno', 'Decapitation', 'Vox Liberatis', 'Reliquary',
      'Fall of Atreus', 'Ballistic Engine', 'Termination', 'Obelisk',
      'Exfiltration', 'Vortex', 'Reclamation', 'Disruption',
      'Purgation', 'Other / Not Listed'
    ];
    if (!allowedOperations.includes(operation)) throw new TypeError('Select a valid Operation for this Hunt.');
    if (!['Yes', 'No'].includes(geneSeed) || !Number.isInteger(armouryData) || armouryData < 0 || armouryData > 3) {
      throw new TypeError('Complete the Gene Seed and Armoury Data fields.');
    }
    return { operation, geneSeed, armouryData };
  }

  if (challenge.mode === 'stratagems') {
    const geneSeed = getHuntSelectValue(fields, 'hunt_gene_seed');
    const armouryData = Number(getHuntSelectValue(fields, 'hunt_armoury_data'));
    if (!['Yes', 'No'].includes(geneSeed) || !Number.isInteger(armouryData) || armouryData < 0 || armouryData > 3) {
      throw new TypeError('Complete the Gene Seed and Armoury Data fields.');
    }
    return { geneSeed, armouryData };
  }

  if (challenge.mode === 'siege') {
    const rawWaves = fields.getTextInputValue('hunt_waves_completed');
    if (!/^\\d+$/.test(rawWaves)) throw new TypeError('Waves completed must be a positive whole number.');
    const wavesCompleted = Number(rawWaves);
    if (!Number.isSafeInteger(wavesCompleted) || wavesCompleted < 1) {
      throw new TypeError('Waves completed must be a positive whole number.');
    }
    return { wavesCompleted };
  }

  if (challenge.mode === 'pvp') {
    const gameMode = getHuntSelectValue(fields, 'hunt_game_mode');
    const result = getHuntSelectValue(fields, 'hunt_result');
    const allowedModes = challenge.gameModeOptions || [
      'Capture and Control', 'Seize Ground', 'Annihilation', 'Helbrute Onslaught'
    ];
    if (!allowedModes.includes(gameMode) || !['Victory', 'Defeat'].includes(result)) {
      throw new TypeError('Select a valid PVP game mode and match result.');
    }
    return { gameMode, result };
  }

  throw new TypeError('Unsupported Hunt game mode.');
}

function calculateHuntPoints(challenge, details, participantCount, doubleAar) {
  const scoring = challenge.scoring;
  if (scoring.type === 'fixed') {
    const base = Number(scoring.points);
    if (!Number.isFinite(base) || base < 0) throw new TypeError('Hunt fixed points are not configured correctly.');
    return (doubleAar ? base * 2 : base) + (participantCount > 1 ? 1 : 0);
  }
  if (scoring.type === 'operations') {
    return calculateOperationsPoints({
      difficulty: scoring.difficulty,
      geneSeed: details.geneSeed,
      armouryData: Number(details.armouryData),
      participantCount,
      doubleAar
    });
  }
  if (scoring.type === 'stratagems') {
    return calculateStratagemsPoints({
      difficulty: scoring.difficulty,
      geneSeed: details.geneSeed,
      armouryData: Number(details.armouryData),
      participantCount,
      doubleAar
    });
  }
  if (scoring.type === 'siege') {
    return calculateSiegePoints({
      difficulty: scoring.difficulty,
      wavesCompleted: Number(details.wavesCompleted),
      participantCount,
      doubleAar
    });
  }
  if (scoring.type === 'pvp') {
    return calculatePvpPoints({
      gameMode: details.gameMode,
      result: details.result,
      participantCount,
      doubleAar
    });
  }
  throw new TypeError('Unsupported Hunt scoring configuration.');
}

async function submitHunt(interaction, config, challenge) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let message = null;

  try {
    validateChallenge(challenge);
    const selectedSquad = challenge.solo
      ? []
      : [...(interaction.fields.getSelectedUsers('hunt_squad')?.values() || [])];
    if (selectedSquad.some(user => user.bot)) {
      throw new Error('Bot accounts cannot participate in Hunts.');
    }
    if (selectedSquad.some(user => user.id === interaction.user.id)) {
      throw new Error('You are automatically included; do not select yourself again.');
    }

    const participantIds = [...new Set([
      interaction.user.id,
      ...selectedSquad.map(user => user.id)
    ])];
    if (participantIds.length > 3) {
      throw new Error('A Hunt squad cannot exceed three unique participants.');
    }
    // Every selected squad member is recorded as a challenge completer.
    const completerIds = [...participantIds];

    const guildMembers = [];
    for (const userId of participantIds) {
      const member = await interaction.guild.members.fetch(userId);
      if (!member || member.user.bot) throw new Error('All Hunt participants must be active human server members.');
      guildMembers.push(member);
      await ensureMemberFromDiscord(member, config);
    }

    const details = buildHuntDetails(challenge, interaction.fields);

    const doubleAarApplied = await captureDoubleAarEligibility();
    const pointsPerParticipant = calculateHuntPoints(
      challenge,
      details,
      participantIds.length,
      doubleAarApplied
    );
    const preparedFiles = await prepareEvidenceFiles(interaction.fields.getUploadedFiles('hunt_evidence'));
    const reviewChannelId = config.channels.huntReview;
    if (!reviewChannelId) throw new Error('The Hunt review channel is not configured.');

    const result = await createHuntSubmission({
      challengeKey: challenge.key,
      submitterId: interaction.user.id,
      reviewChannelId,
      completerIds,
      participantIds,
      details,
      pointsPerParticipant,
      doubleAarApplied,
      rewardRoleId: challenge.rewardRoleId,
      evidence: preparedFiles.map(file => ({
        fileName: file.name,
        fileUrl: file.originalUrl,
        contentType: file.contentType,
        fileSize: file.size
      }))
    });

    const reviewChannel = await interaction.guild.channels.fetch(reviewChannelId);
    if (!reviewChannel?.isTextBased() || !reviewChannel.isSendable()) {
      throw new Error('The Hunt review channel is unavailable.');
    }

    const reviewCard = buildHuntReviewCard({
      submission: {
        id: result.submissionId,
        challenge_key: challenge.key,
        submitter_id: interaction.user.id,
        details_json: JSON.stringify(details),
        points_per_participant: pointsPerParticipant,
        double_aar_applied: doubleAarApplied ? 1 : 0,
        safety_flag: result.safetyFlag,
        reward_role_id: challenge.rewardRoleId
      },
      challenge,
      participantIds,
      completerIds,
      evidence: preparedFiles.map(file => file.name),
      status: result.status
    });

    message = await reviewChannel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [reviewCard],
      files: preparedFiles.map(file =>
        new AttachmentBuilder(file.buffer, { name: file.name })
      ),
      allowedMentions: { parse: [] }
    });

    const attachedEvidence = await fetchReviewEvidenceAttachments(
      reviewChannel,
      message,
      preparedFiles,
      'Hunt'
    );

    await updateHuntEvidenceArchive(result.submissionId, attachedEvidence.map(file => ({
      fileName: file.name,
      fileUrl: file.url,
      attachmentId: file.id,
      contentType: file.contentType,
      fileSize: file.size
    })));
    await attachHuntReviewReferences(result.submissionId, {
      messageId: message.id,
      evidenceThreadId: null
    });

    await message.react('✅');
    await message.react('❌');

    if (result.safetyFlag) {
      await alertNco(
        interaction.client,
        config,
        `HUNT SAFETY FLAG — Submission #${result.submissionId}\nChallenge: ${challenge.name}\nCompleter overlap: ${result.duplicateIds.join(', ')}\nThis is an automatic flag for manual review, not a finding of fraud.\nReview: https://discord.com/channels/${interaction.guild.id}/${reviewChannelId}/${message.id}`
      );
    }

    await interaction.editReply({
      content: `Hunt submission #${result.submissionId} has been sent for review.${result.safetyFlag ? ' It was also flagged for manual safety review.' : ''}`
    });
  } catch (error) {
    console.error('Hunt submission failed:', error);
    await interaction.editReply({
      content: `Your Hunt submission could not be completed: ${error.message}`
    });
  }
}

function registerHuntInteractions(client, config) {
  registerInteractionHandler(client, async interaction => {
    try {
      if (interaction.isButton() && interaction.customId === 'zarts_aar_hunts') {
        const challenges = getConfiguredChallenges();
        if (challenges.length === 0) {
          await interaction.reply({
            content: 'The White Scars Hunt catalogue is currently empty. New Hunt challenges will be added with their own approved requirements and rewards.',
            flags: MessageFlags.Ephemeral
          });
          return;
        }
        await interaction.reply({
          content: '**Choose a Hunt challenge**',
          components: [createHuntMenu()],
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      if (interaction.isStringSelectMenu() && interaction.customId === 'zarts_hunt_challenge') {
        const challenge = getConfiguredChallenges().find(item => item.key === interaction.values[0]);
        if (!challenge) {
          await interaction.reply({ content: 'That Hunt challenge is no longer configured.', flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.showModal(createHuntModal(challenge));
        return;
      }

      if (interaction.isModalSubmit() && interaction.customId.startsWith('zarts_hunt_submit:')) {
        const challengeKey = interaction.customId.split(':')[1];
        const challenge = getConfiguredChallenges().find(item => item.key === challengeKey);
        if (!challenge) {
          await interaction.reply({ content: 'That Hunt challenge is no longer configured.', flags: MessageFlags.Ephemeral });
          return;
        }
        await submitHunt(interaction, config, challenge);
      }
    } catch (error) {
      console.error('Hunt interaction failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'The Hunt interaction could not be completed. Please try again.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = {
  getConfiguredChallenges,
  validateChallenge,
  createHuntMenu,
  createHuntModal,
  calculateHuntPoints,
  buildHuntDetails,
  registerHuntInteractions
};
