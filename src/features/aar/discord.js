'use strict';

const { registerInteractionHandler } = require('../../discord/interaction-router');

const {
  MessageFlags,
  AttachmentBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  FileUploadBuilder,
  LabelBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder
} = require('discord.js');

const { ensureMemberFromDiscord } = require('../ranks/bootstrap');
const {
  createAarReport,
  attachAarReviewReferences,
  updateAarEvidenceArchive
} = require('../../database/repositories/aar');
const { captureDoubleAarEligibility } = require('../../database/repositories/double-aar');
const {
  calculateOperationsPoints,
  calculateStratagemsPoints,
  calculateSiegePoints,
  calculatePvpPoints,
  OPERATIONS_DIFFICULTY_POINTS,
  STRATAGEMS_DIFFICULTY_POINTS,
  SIEGE_DIFFICULTY_POINTS,
  PVP_GAME_MODES
} = require('./scoring');
const { prepareEvidenceFiles } = require('./evidence');
s=s.replace("const { prepareEvidenceFiles } = require('./evidence');","const { prepareEvidenceFiles } = require('./evidence');\nconst { buildAarReviewCard } = require('../../discord/review-cards');");

const OPERATIONS = [
  'Inferno',
  'Decapitation',
  'Vox Liberatis',
  'Reliquary',
  'Fall of Atreus',
  'Ballistic Engine',
  'Termination',
  'Obelisk',
  'Exfiltration',
  'Vortex',
  'Reclamation',
  'Disruption',
  'Purgation',
  'Other / Not Listed'
];

function selectField(customId, label, values) {
  const select = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(values.map(value => ({ label: value, value })));

  return new LabelBuilder()
    .setLabel(label)
    .setStringSelectMenuComponent(select);
}

function squadField(customId) {
  const selector = new UserSelectMenuBuilder()
    .setCustomId(customId)
    .setPlaceholder('Select up to 2 Brotherhood Members')
    .setMinValues(0)
    .setMaxValues(2)
    .setRequired(false);

  return new LabelBuilder()
    .setLabel('Brotherhood Members')
    .setDescription('You are automatically included. Select up to 2 Brotherhood Members.')
    .setUserSelectMenuComponent(selector);
}

function evidenceField(customId) {
  const upload = new FileUploadBuilder()
    .setCustomId(customId)
    .setMinValues(1)
    .setMaxValues(6)
    .setRequired(true);

  return new LabelBuilder()
    .setLabel('Evidence Files')
    .setDescription('Upload 1–6 proof files. Maximum 10 MB per file.')
    .setFileUploadComponent(upload);
}

function createPanel() {
  const embed = new EmbedBuilder()
    .setTitle('WHITE SCARS — AFTER ACTION REPORTS')
    .setDescription([
      'Select the game mode you completed to submit an After Action Report.',
      '',
      '⚔️ **Operations**',
      '🎯 **Stratagems**',
      '🛡️ **Siege**',
      '🏆 **PVP**',
      '🏹 **Hunts**',
      '',
      'Reports require approval from an Administrator, High Officer, NCO or Great Khan before AAR Points are awarded.'
    ].join('\n'));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('zarts_aar_operations').setLabel('Operations').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('zarts_aar_stratagems').setLabel('Stratagems').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('zarts_aar_siege').setLabel('Siege').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('zarts_aar_pvp').setLabel('PVP').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('zarts_aar_hunts').setLabel('Hunts').setStyle(ButtonStyle.Secondary)
  );

  return { embeds: [embed], components: [row] };
}

function createDifficultyMenu(mode, points) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`zarts_aar_difficulty_${mode}`)
    .setPlaceholder(`Choose ${mode} difficulty`)
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(Object.keys(points).map(value => ({ label: value, value })));

  return new ActionRowBuilder().addComponents(menu);
}

function createAarModal(mode, difficulty = null) {
  const components = [];

  if (mode === 'operations') {
    components.push(
      selectField('aar_operation', 'Operation', OPERATIONS),
      selectField('aar_gene_seed', 'Gene Seed', ['Yes', 'No']),
      selectField('aar_armoury_data', 'Armoury Data', ['0', '1', '2', '3']),
      squadField('aar_squad'),
      evidenceField('aar_evidence')
    );
  } else if (mode === 'stratagems') {
    components.push(
      selectField('aar_gene_seed', 'Gene Seed', ['Yes', 'No']),
      selectField('aar_armoury_data', 'Armoury Data', ['0', '1', '2', '3']),
      squadField('aar_squad'),
      evidenceField('aar_evidence')
    );
  } else if (mode === 'siege') {
    const waves = new TextInputBuilder()
      .setCustomId('aar_siege_waves')
      .setStyle(TextInputStyle.Short)
      .setMinLength(1)
      .setMaxLength(16)
      .setPlaceholder('Enter a positive whole number')
      .setRequired(true);

    components.push(
      new LabelBuilder()
        .setLabel('Waves Completed')
        .setDescription('Enter the total number of waves completed.')
        .setTextInputComponent(waves),
      squadField('aar_squad'),
      evidenceField('aar_evidence')
    );
  } else if (mode === 'pvp') {
    components.push(
      selectField('aar_pvp_game_mode', 'PVP Game Mode', PVP_GAME_MODES),
      selectField('aar_pvp_result', 'Match Result', ['Victory', 'Defeat']),
      squadField('aar_squad'),
      evidenceField('aar_evidence')
    );
  } else {
    throw new TypeError('Unknown AAR game mode.');
  }

  const modal = new ModalBuilder()
    .setCustomId(`zarts_aar_submit_${mode}_${difficulty || 'none'}`)
    .setTitle(`${mode[0].toUpperCase() + mode.slice(1)} AAR`);

  modal.addLabelComponents(...components);
  return modal;
}

function getStringValue(fields, customId) {
  const values = fields.getStringSelectValues(customId);
  return values?.[0] || null;
}

function buildReportDetails(mode, fields) {
  if (mode === 'operations') {
    return {
      operation: getStringValue(fields, 'aar_operation'),
      geneSeed: getStringValue(fields, 'aar_gene_seed'),
      armouryData: Number(getStringValue(fields, 'aar_armoury_data'))
    };
  }
  if (mode === 'stratagems') {
    return {
      geneSeed: getStringValue(fields, 'aar_gene_seed'),
      armouryData: Number(getStringValue(fields, 'aar_armoury_data'))
    };
  }
  if (mode === 'siege') {
    const rawWaves = fields.getTextInputValue('aar_siege_waves');
    if (!/^\d+$/.test(rawWaves)) {
      throw new TypeError('Enter a valid positive whole number of waves completed.');
    }
    const wavesCompleted = Number(rawWaves);
    if (!Number.isSafeInteger(wavesCompleted) || wavesCompleted < 1) {
      throw new TypeError('Enter a valid positive whole number of waves completed.');
    }
    return { wavesCompleted };
  }
  if (mode === 'pvp') {
    return {
      pvpGameMode: getStringValue(fields, 'aar_pvp_game_mode'),
      result: getStringValue(fields, 'aar_pvp_result')
    };
  }
  throw new TypeError('Unknown AAR game mode.');
}

function calculatePoints(mode, difficulty, details, participantCount, doubleAar) {
  if (mode === 'operations') {
    return calculateOperationsPoints({
      difficulty,
      geneSeed: details.geneSeed,
      armouryData: details.armouryData,
      participantCount,
      doubleAar
    });
  }
  if (mode === 'stratagems') {
    return calculateStratagemsPoints({
      difficulty,
      geneSeed: details.geneSeed,
      armouryData: details.armouryData,
      participantCount,
      doubleAar
    });
  }
  if (mode === 'siege') {
    return calculateSiegePoints({
      difficulty,
      wavesCompleted: details.wavesCompleted,
      participantCount,
      doubleAar
    });
  }
  return calculatePvpPoints({
    gameMode: details.pvpGameMode,
    result: details.result,
    participantCount,
    doubleAar
  });
}

function formatPoints(value) {
  return Number(value.toFixed(2)).toString();
}

async function submitAar(interaction, mode, difficulty, config) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  let reportId = null;
  let reviewMessage = null;

  try {
    if (!interaction.guild) throw new Error('AAR submissions must be made inside the Chapter server.');

    const reviewChannelId = config.channels.aarReview;
    if (!reviewChannelId) throw new Error('The AAR review channel is not configured.');

    const reviewChannel = await interaction.guild.channels.fetch(reviewChannelId);
    if (!reviewChannel?.isTextBased() || !reviewChannel.isSendable()) {
      throw new Error('The configured AAR review channel is unavailable.');
    }

    const selectedUsers = interaction.fields.getSelectedUsers('aar_squad');
    const teammates = [...(selectedUsers?.values() || [])];
    if (teammates.some(user => user.bot) || new Set(teammates.map(user => user.id)).size !== teammates.length) {
      throw new Error('Select valid, unique human squad members.');
    }
    if (teammates.some(user => user.id === interaction.user.id)) {
      throw new Error('You are automatically included; do not select yourself again.');
    }

    const participantIds = [interaction.user.id, ...teammates.map(user => user.id)];
    if (participantIds.length > 3) throw new Error('A squad cannot exceed three participants.');

    for (const userId of participantIds) {
      const member = await interaction.guild.members.fetch(userId);
      if (!member || member.user.bot) throw new Error('All squad members must be active human server members.');
      await ensureMemberFromDiscord(member, config);
    }

    const details = buildReportDetails(mode, interaction.fields);
    if (mode === 'operations' && !OPERATIONS.includes(details.operation)) {
      throw new Error('Select a valid operation.');
    }

    const doubleAarApplied = await captureDoubleAarEligibility();
    const points = calculatePoints(mode, difficulty, details, participantIds.length, doubleAarApplied);
    const uploadedFiles = interaction.fields.getUploadedFiles('aar_evidence');
    const preparedFiles = await prepareEvidenceFiles(uploadedFiles);

    const reportDetails = {
      mode,
      difficulty,
      ...details,
      doubleAarApplied
    };

    reportId = await createAarReport({
      submitterId: interaction.user.id,
      guildId: interaction.guild.id,
      gameMode: mode,
      operationName: details.operation || null,
      difficulty,
      details: reportDetails,
      pointsPerParticipant: points,
      doubleAarApplied,
      participantIds,
      evidence: preparedFiles.map(file => ({
        fileName: file.name,
        fileUrl: file.originalUrl,
        contentType: file.contentType,
        fileSize: file.size
      }))
    });

    const reviewCard = buildAarReviewCard({
      report: {
        id: reportId,
        game_mode: mode,
        created_at: new Date().toISOString(),
        submitter_id: interaction.user.id,
        details_json: JSON.stringify(reportDetails),
        points_per_participant: points
      },
      participantIds,
      evidence: preparedFiles.map(file => file.name),
      status: 'pending'
    });

    reviewMessage = await reviewChannel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [reviewCard],
      files: preparedFiles.map(file =>
        new AttachmentBuilder(file.buffer, { name: file.name })
      ),
      allowedMentions: { parse: [] }
    });

    const attachedEvidence = [...reviewMessage.attachments.values()];
    const attachmentsMatch = attachedEvidence.length === preparedFiles.length &&
      attachedEvidence.every((file, index) => file.name === preparedFiles[index].name);
    if (!attachmentsMatch) {
      await reviewMessage.delete().catch(() => {});
      throw new Error('The original evidence attachments could not be verified on the AAR review card.');
    }

    await updateAarEvidenceArchive(reportId, attachedEvidence.map((file, index) => ({
      fileName: preparedFiles[index].name,
      fileUrl: file.url,
      contentType: file.contentType || preparedFiles[index].contentType,
      fileSize: file.size || preparedFiles[index].size
    })));
    await attachAarReviewReferences(reportId, {
      messageId: reviewMessage.id,
      evidenceThreadId: null
    });

    await reviewMessage.react('✅');
    await reviewMessage.react('❌');

    await interaction.editReply({
      content: `Your AAR #${reportId} has been submitted for review. You will receive AAR Points only after approval.`
    });
  } catch (error) {
    console.error('AAR submission failed:', error);

    if (reviewMessage && !reportId) {
      await reviewMessage.delete().catch(() => {});
    }

    await interaction.editReply({
      content: reportId
        ? `AAR #${reportId} was saved as pending, but evidence/review setup did not finish. An officer will need to investigate before it can be reviewed.`
        : `Your AAR could not be submitted: ${error.message}`
    });
  }
}

const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

function registerAarInteractions(client, config, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    try {
      if (interaction.isChatInputCommand() && interaction.commandName === 'aar-panel') {
        if (!isCommandAllowed(interaction, permissionPolicy)) {
          await denyInteraction(interaction);
          return;
        }
        const reportChannelId = config.channels.report;
        if (!reportChannelId) {
          await interaction.reply({ content: 'The AAR report channel is not configured.', flags: MessageFlags.Ephemeral });
          return;
        }
        const channel = await interaction.guild.channels.fetch(reportChannelId);
        if (!channel?.isTextBased() || !channel.isSendable()) {
          await interaction.reply({ content: 'The configured AAR report channel is unavailable.', flags: MessageFlags.Ephemeral });
          return;
        }
        await channel.send(createPanel());
        await interaction.reply({ content: `The AAR panel was published in <#${reportChannelId}>.`, flags: MessageFlags.Ephemeral });
        return;
      }

      if (interaction.isButton()) {
        const buttonModes = {
          zarts_aar_operations: 'operations',
          zarts_aar_stratagems: 'stratagems',
          zarts_aar_siege: 'siege',
          zarts_aar_pvp: 'pvp'
        };
        const mode = buttonModes[interaction.customId];
        if (!mode) return;

        if (mode === 'pvp') {
          await interaction.showModal(createAarModal('pvp'));
        } else {
          const points = mode === 'operations'
            ? OPERATIONS_DIFFICULTY_POINTS
            : mode === 'stratagems'
              ? STRATAGEMS_DIFFICULTY_POINTS
              : SIEGE_DIFFICULTY_POINTS;
          await interaction.reply({
            content: `**Select ${mode[0].toUpperCase() + mode.slice(1)} Difficulty**`,
            components: [createDifficultyMenu(mode, points)],
            flags: MessageFlags.Ephemeral
          });
        }
        return;
      }

      if (interaction.isStringSelectMenu() && interaction.customId.startsWith('zarts_aar_difficulty_')) {
        const mode = interaction.customId.replace('zarts_aar_difficulty_', '');
        const validPoints = {
          operations: OPERATIONS_DIFFICULTY_POINTS,
          stratagems: STRATAGEMS_DIFFICULTY_POINTS,
          siege: SIEGE_DIFFICULTY_POINTS
        };
        const difficulty = interaction.values[0];
        if (!validPoints[mode] || !Object.hasOwn(validPoints[mode], difficulty)) {
          await interaction.reply({ content: 'That difficulty selection is invalid. Start again from the AAR panel.', flags: MessageFlags.Ephemeral });
          return;
        }
        await interaction.showModal(createAarModal(mode, difficulty));
        return;
      }

      if (interaction.isModalSubmit() && interaction.customId.startsWith('zarts_aar_submit_')) {
        const [, , , mode, difficultyValue] = interaction.customId.split('_');
        const difficulty = difficultyValue === 'none' ? null : difficultyValue;
        if (!['operations', 'stratagems', 'siege', 'pvp'].includes(mode)) {
          await interaction.reply({ content: 'This AAR form is invalid. Please start again.', flags: MessageFlags.Ephemeral });
          return;
        }
        await submitAar(interaction, mode, difficulty, config);
      }
    } catch (error) {
      console.error('AAR interaction failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'The AAR interaction could not be completed. Please try again later.', flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
  });
}

module.exports = {
  createPanel,
  createDifficultyMenu,
  createAarModal,
  registerAarInteractions
};
