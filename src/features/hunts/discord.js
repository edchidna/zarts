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

const { HUNT_CHALLENGES, getHuntChallenge } = require('./catalogue');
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
const { alertNco } = require('./rewards');

function getConfiguredChallenges() {
  return HUNT_CHALLENGES.filter(challenge => {
    try {
      validateChallenge(challenge);
      return Boolean(process.env[challenge.rewardRoleEnv]);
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
  if (!challenge.rewardRoleEnv || !process.env[challenge.rewardRoleEnv]) {
    throw new TypeError(`Hunt ${challenge.key} has no configured reward role.`);
  }
  if (!challenge.scoring || !['operations', 'stratagems', 'siege', 'pvp', 'fixed'].includes(challenge.scoring.type)) {
    throw new TypeError(`Hunt ${challenge.key} requires a supported scoring configuration.`);
  }
  if (!Array.isArray(challenge.fields) || challenge.fields.length > 2) {
    throw new TypeError('Hunt forms support at most two challenge-specific fields in addition to the standard fields.');
  }
  const completerMin = challenge.completerMin ?? 1;
  const completerMax = challenge.completerMax ?? 3;
  if (
    !Number.isInteger(completerMin) ||
    !Number.isInteger(completerMax) ||
    completerMin < 1 ||
    completerMax < completerMin ||
    completerMax > 3
  ) {
    throw new TypeError('Hunt completer limits must be between one and three.');
  }
  for (const field of challenge.fields) {
    if (!/^[a-z0-9_]{2,32}$/.test(field.id) || !field.label) {
      throw new TypeError('Every Hunt form field requires a valid ID and label.');
    }
    if (!['select', 'text', 'number'].includes(field.type)) {
      throw new TypeError(`Unsupported Hunt form field type: ${field.type}`);
    }
    if (field.type === 'select' && (!Array.isArray(field.options) || field.options.length < 1 || field.options.length > 25)) {
      throw new TypeError(`Hunt select field ${field.id} requires between one and 25 options.`);
    }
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

function createHuntModal(challenge) {
  validateChallenge(challenge);
  const components = [];

  const completers = new UserSelectMenuBuilder()
    .setCustomId('hunt_completers')
    .setPlaceholder('Select challenge completers')
    .setMinValues(challenge.completerMin || 1)
    .setMaxValues(challenge.completerMax || 3);
  components.push(
    new LabelBuilder()
      .setLabel('Challenge Completers')
      .setDescription('Select the members who personally completed the Hunt challenge.')
      .setUserSelectMenuComponent(completers)
  );

  const squad = new UserSelectMenuBuilder()
    .setCustomId('hunt_squad')
    .setPlaceholder('Select additional squad members')
    .setMinValues(0)
    .setMaxValues(2)
    .setRequired(false);
  components.push(
    new LabelBuilder()
      .setLabel('Additional Participants')
      .setDescription('You are included automatically. Total squad size cannot exceed three.')
      .setUserSelectMenuComponent(squad)
  );

  for (const field of challenge.fields) {
    if (field.type === 'select') {
      const menu = new StringSelectMenuBuilder()
        .setCustomId(`hunt_field_${field.id}`)
        .setPlaceholder(field.label)
        .setMinValues(1)
        .setMaxValues(1)
        .addOptions(field.options.map(option =>
          typeof option === 'string'
            ? { label: option, value: option }
            : option
        ));
      const label = new LabelBuilder().setLabel(field.label).setStringSelectMenuComponent(menu);
      if (field.description) label.setDescription(field.description);
      components.push(label);
    } else {
      const input = new TextInputBuilder()
        .setCustomId(`hunt_field_${field.id}`)
        .setStyle(TextInputStyle.Short)
        .setMinLength(1)
        .setMaxLength(100)
        .setPlaceholder(field.placeholder || field.label)
        .setRequired(field.required !== false);
      const label = new LabelBuilder().setLabel(field.label).setTextInputComponent(input);
      if (field.description) label.setDescription(field.description);
      components.push(label);
    }
  }

  const evidence = new FileUploadBuilder()
    .setCustomId('hunt_evidence')
    .setMinValues(1)
    .setMaxValues(6);
  components.push(
    new LabelBuilder()
      .setLabel('Evidence Files')
      .setDescription('Upload 1–6 proof files. Maximum 10 MB per file.')
      .setFileUploadComponent(evidence)
  );

  if (components.length > 5) {
    throw new RangeError('Hunt modal exceeds Discord’s five-component limit.');
  }

  const modal = new ModalBuilder()
    .setCustomId(`zarts_hunt_submit:${challenge.key}`)
    .setTitle(`${challenge.name.slice(0, 35)} Submission`);
  modal.addLabelComponents(...components);
  return modal;
}

function readHuntField(fields, field) {
  const id = `hunt_field_${field.id}`;
  if (field.type === 'select') {
    return fields.getStringSelectValues(id)?.[0] || null;
  }
  const value = fields.getTextInputValue(id);
  if (field.type === 'number') {
    if (!/^\d+$/.test(value)) throw new TypeError(`${field.label} must be a whole number.`);
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < (field.min ?? 0) || number > (field.max ?? Number.MAX_SAFE_INTEGER)) {
      throw new TypeError(`${field.label} is outside the allowed range.`);
    }
    return number;
  }
  return value;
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
      geneSeed: details[scoring.geneSeedField || 'geneSeed'],
      armouryData: Number(details[scoring.armouryDataField || 'armouryData']),
      participantCount,
      doubleAar
    });
  }
  if (scoring.type === 'stratagems') {
    return calculateStratagemsPoints({
      difficulty: scoring.difficulty,
      geneSeed: details[scoring.geneSeedField || 'geneSeed'],
      armouryData: Number(details[scoring.armouryDataField || 'armouryData']),
      participantCount,
      doubleAar
    });
  }
  if (scoring.type === 'siege') {
    return calculateSiegePoints({
      difficulty: scoring.difficulty,
      wavesCompleted: Number(details[scoring.wavesField || 'wavesCompleted']),
      participantCount,
      doubleAar
    });
  }
  if (scoring.type === 'pvp') {
    return calculatePvpPoints({
      gameMode: details[scoring.gameModeField || 'gameMode'],
      result: details[scoring.resultField || 'result'],
      participantCount,
      doubleAar
    });
  }
  throw new TypeError('Unsupported Hunt scoring configuration.');
}

async function submitHunt(interaction, config, challenge) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    validateChallenge(challenge);
    const completers = [...interaction.fields.getSelectedUsers('hunt_completers').values()];
    const supporters = [...interaction.fields.getSelectedUsers('hunt_squad').values()];
    if (completers.some(user => user.bot) || supporters.some(user => user.bot)) {
      throw new Error('Bot accounts cannot participate in Hunts.');
    }

    const completerIds = [...new Set(completers.map(user => user.id))];
    const participantIds = [...new Set([
      interaction.user.id,
      ...completerIds,
      ...supporters.map(user => user.id)
    ])];
    if (completerIds.length < (challenge.completerMin || 1) || completerIds.length > (challenge.completerMax || 3)) {
      throw new Error('Select the required number of challenge completers.');
    }
    if (participantIds.length > 3) {
      throw new Error('A Hunt squad cannot exceed three unique participants.');
    }

    const guildMembers = [];
    for (const userId of participantIds) {
      const member = await interaction.guild.members.fetch(userId);
      if (!member || member.user.bot) throw new Error('All Hunt participants must be active human server members.');
      guildMembers.push(member);
      await ensureMemberFromDiscord(member, config);
    }

    const details = {};
    for (const field of challenge.fields) {
      details[field.id] = readHuntField(interaction.fields, field);
    }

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
      rewardRoleId: process.env[challenge.rewardRoleEnv],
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
        reward_role_id: process.env[challenge.rewardRoleEnv]
      },
      challenge,
      participantIds,
      completerIds,
      evidence: preparedFiles.map(file => file.name),
      status: result.status
    });

    const message = await reviewChannel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [reviewCard],
      files: preparedFiles.map(file =>
        new AttachmentBuilder(file.buffer, { name: file.name })
      ),
      allowedMentions: { parse: [] }
    });

    const attachedEvidence = [...message.attachments.values()];
    const attachmentsMatch = attachedEvidence.length === preparedFiles.length &&
      attachedEvidence.every((file, index) => file.name === preparedFiles[index].name);
    if (!attachmentsMatch) {
      await message.delete().catch(() => {});
      throw new Error('The original evidence attachments could not be verified on the Hunt review card.');
    }

    await updateHuntEvidenceArchive(result.submissionId, attachedEvidence.map((file, index) => ({
      fileName: preparedFiles[index].name,
      fileUrl: file.url,
      contentType: file.contentType || preparedFiles[index].contentType,
      fileSize: file.size || preparedFiles[index].size
    })));
    await attachHuntReviewReferences(result.submissionId, {
      messageId: message.id,
      evidenceThreadId: null
    });

    await message.react('✅');
    await message.react('❌');

    if (result.safetyFlag) {
      embed.addFields({
        name: 'Safety Flag — Manual Review Required',
        value: result.safetyFlag
      });
    }

    const collage = await createEvidenceCollage(preparedFiles);
    const message = await reviewChannel.send({
      embeds: [embed],
      files: collage ? [{ attachment: collage, name: `hunt-${result.submissionId}-evidence-collage.png` }] : [],
      allowedMentions: { users: participantIds }
    });

    const thread = await message.startThread({
      name: `Hunt #${result.submissionId} Evidence`,
      autoArchiveDuration: 1440
    });
    const archivedFiles = await archiveEvidenceFiles(thread, preparedFiles);
    await updateHuntEvidenceArchive(result.submissionId, archivedFiles);
    await attachHuntReviewReferences(result.submissionId, {
      messageId: message.id,
      evidenceThreadId: thread.id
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
  registerHuntInteractions
};
