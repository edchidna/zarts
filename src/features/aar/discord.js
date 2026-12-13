'use strict';

const {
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

const { ensureMember } = require('../../database/repositories/members');
const {
  createAarReport,
  attachAarReviewReferences,
  attachAarOverviewReference,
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
const {
  prepareEvidenceFiles,
  createEvidenceCollage,
  archiveEvidenceFiles
} = require('./evidence');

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
    .setPlaceholder('Select up to 2 teammates')
    .setMinValues(0)
    .setMaxValues(2);

  return new LabelBuilder()
    .setLabel('Squad Members')
    .setDescription('You are automatically included. Select up to two teammates.')
    .setUserSelectMenuComponent(selector);
}

function evidenceField(customId) {
  const upload = new FileUploadBuilder()
    .setCustomId(customId)
    .setMinValues(1)
    .setMaxValues(6);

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
      'AAR Points are awarded after an authorized Administrator or Great Khan approves the report.'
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
  await interaction.deferReply({ ephemeral: true });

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
      await ensureMember(
        member.id,
        interaction.guild.id,
        member.joinedAt?.toISOString() || null
      );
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

    const collage = await createEvidenceCollage(preparedFiles);
    const embed = new EmbedBuilder()
      .setTitle(`AAR #${reportId} — ${mode.toUpperCase()}`)
      .setDescription([
        '**Status:** Pending review',
        `**Submitter:** <@${interaction.user.id}>`,
        `**Squad:** ${participantIds.map(id => `<@${id}>`).join(', ')}`,
        `**Difficulty:** ${difficulty || 'Not applicable'}`,
        `**Per-member AAR Points:** ${formatPoints(points)}`,
        `**Double AAR:** ${doubleAarApplied ? 'Active at submission' : 'Not active'}`,
        `**Evidence files:** ${preparedFiles.length}`
      ].join('\n'))
      .addFields(
        ...Object.entries(details).map(([key, value]) => ({
          name: key.replace(/[A-Z]/g, letter => ` ${letter}`).replace(/^./, letter => letter.toUpperCase()),
          value: String(value),
          inline: true
        }))
      );

    reviewMessage = await reviewChannel.send({
      embeds: [embed],
      files: collage ? [{ attachment: collage, name: `aar-${reportId}-evidence-collage.png` }] : [],
      allowedMentions: { users: [interaction.user.id, ...participantIds.slice(1)] }
    });

    if (config.channels.reportOverview) {
      try {
        const overviewChannel = await interaction.guild.channels.fetch(config.channels.reportOverview);
        if (overviewChannel?.isTextBased() && overviewChannel.isSendable()) {
          const overviewMessage = await overviewChannel.send({
            embeds: [embed],
            allowedMentions: { users: [interaction.user.id, ...participantIds.slice(1)] }
          });
          await attachAarOverviewReference(reportId, overviewMessage.id);
        }
      } catch (overviewError) {
        console.error(`Could not post AAR #${reportId} to the report overview channel:`, overviewError);
      }
    }

    const thread = await reviewMessage.startThread({
      name: `AAR #${reportId} Evidence`,
      autoArchiveDuration: 1440
    });
    const archivedFiles = await archiveEvidenceFiles(thread, preparedFiles);
    await updateAarEvidenceArchive(reportId, archivedFiles);
    await attachAarReviewReferences(reportId, {
      messageId: reviewMessage.id,
      evidenceThreadId: thread.id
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
  client.on('interactionCreate', async interaction => {
    try {
      if (interaction.isChatInputCommand() && interaction.commandName === 'aar-panel') {
        if (!isCommandAllowed(interaction, permissionPolicy)) {
          await denyInteraction(interaction);
          return;
        }
        const reportChannelId = config.channels.report;
        if (!reportChannelId) {
          await interaction.reply({ content: 'The AAR report channel is not configured.', ephemeral: true });
          return;
        }
        const channel = await interaction.guild.channels.fetch(reportChannelId);
        if (!channel?.isTextBased() || !channel.isSendable()) {
          await interaction.reply({ content: 'The configured AAR report channel is unavailable.', ephemeral: true });
          return;
        }
        await channel.send(createPanel());
        await interaction.reply({ content: `The AAR panel was published in <#${reportChannelId}>.`, ephemeral: true });
        return;
      }

      if (interaction.isButton()) {
        if (interaction.customId === 'zarts_aar_hunts') {
          await interaction.reply({
            content: 'The White Scars Hunt catalogue is currently empty. New Hunt challenges will be added with their own approved requirements and rewards.',
            ephemeral: true
          });
          return;
        }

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
            ephemeral: true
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
          await interaction.reply({ content: 'That difficulty selection is invalid. Start again from the AAR panel.', ephemeral: true });
          return;
        }
        await interaction.showModal(createAarModal(mode, difficulty));
        return;
      }

      if (interaction.isModalSubmit() && interaction.customId.startsWith('zarts_aar_submit_')) {
        const [, , , mode, difficultyValue] = interaction.customId.split('_');
        const difficulty = difficultyValue === 'none' ? null : difficultyValue;
        if (!['operations', 'stratagems', 'siege', 'pvp'].includes(mode)) {
          await interaction.reply({ content: 'This AAR form is invalid. Please start again.', ephemeral: true });
          return;
        }
        await submitAar(interaction, mode, difficulty, config);
      }
    } catch (error) {
      console.error('AAR interaction failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'The AAR interaction could not be completed. Please try again later.', ephemeral: true }).catch(() => {});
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
