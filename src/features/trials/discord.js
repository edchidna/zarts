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

const {
  createTrialSubmission,
  getPendingTrialSubmissionForCompleter,
  releasePendingTrialCompleter,
  attachTrialReviewReferences,
  updateTrialEvidenceArchive
} = require('../../database/repositories/trials');
const { ensureMemberFromDiscord } = require('../ranks/bootstrap');
const { getTrialKeys, checkAdvancedTrialEligibility, checkOfficerTrialEligibility, checkKeshigTrialEligibility } = require('./eligibility');
const { createKeshigSubmission, attachKeshigReviewMessage, updateKeshigEvidence, discardUnlinkedKeshigSubmission, createKeshigSubmissionDraft, getKeshigSubmissionDraft, updateKeshigSubmissionDraftMembers, deleteKeshigSubmissionDraft } = require('../../database/repositories/keshig');
const {
  calculateOperationsPoints,
  calculateStratagemsPoints,
  calculateSiegePoints
} = require('../aar/scoring');
const { prepareEvidenceFiles } = require('../aar/evidence');
const { buildTrialReviewCard } = require('../../discord/review-cards');
const { fetchReviewEvidenceAttachments } = require('../../discord/review-evidence');
const { isCommandAllowed } = require('../../permissions/command-permissions');
const { denyInteraction } = require('../../permissions/denial');

const OPERATION_NAMES = [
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
  'Purgation'
];

const CHAOS_OPERATION_NAMES = [
  'Vox Liberatis',
  'Reliquary',
  'Fall of Atreus',
  'Obelisk',
  'Vortex'
];

const KHAN_STRATAGEMS = [
  { label: 'Inferno', value: 'khan_inferno' },
  { label: 'Decapitation', value: 'khan_decapitation' },
  { label: 'Fall of Atreus', value: 'khan_fall_of_atreus' },
  { label: 'Vortex', value: 'khan_vortex' }
];

function selectField(customId, label, values) {
  const select = new StringSelectMenuBuilder()
    .setCustomId(customId)
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(values.map(value =>
      typeof value === 'string'
        ? { label: value, value }
        : value
    ));
  return new LabelBuilder().setLabel(label).setStringSelectMenuComponent(select);
}

function userField(customId, label, min, max, description) {
  const selector = new UserSelectMenuBuilder()
    .setCustomId(customId)
    .setMinValues(min)
    .setMaxValues(max)
    .setPlaceholder(label)
    .setRequired(min > 0);

  const field = new LabelBuilder()
    .setLabel(label)
    .setUserSelectMenuComponent(selector);
  if (description) field.setDescription(description);
  return field;
}

function evidenceField(label = 'Evidence Files') {
  const upload = new FileUploadBuilder()
    .setCustomId('trial_evidence')
    .setMinValues(1)
    .setMaxValues(6)
    .setRequired(true);
  return new LabelBuilder()
    .setLabel(label)
    .setDescription('Upload 1–6 proof files. Maximum 10 MB per file.')
    .setFileUploadComponent(upload);
}

function textField(customId, label, description, placeholder = 'Enter a whole number') {
  const input = new TextInputBuilder()
    .setCustomId(customId)
    .setStyle(TextInputStyle.Short)
    .setMinLength(1)
    .setMaxLength(80)
    .setPlaceholder(placeholder)
    .setRequired(true);
  const field = new LabelBuilder().setLabel(label).setDescription(description).setTextInputComponent(input);
  return field;
}

function createNeophytePanel() {
  const embed = new EmbedBuilder()
    .setTitle('WHITE SCARS — NEOPHYTE TRIALS')
    .setDescription([
      'Complete all three distinct Neophyte Trials to graduate.',
      '',
      '**Submission requirements:**',
      '• Select 1–2 Trial Completers.',
      '• Select Trial 1, Trial 2 or Trial 3.',
      '• Select 1–2 Brotherhood Members.',
      '• At least one participant, including the submitter, must hold NCO rank or above.',
      '• Trial Completers and Brotherhood Members must be different people.',
      '• Upload 1–6 evidence files (10 MB maximum each).',
      '',
      'Approval records Trial progress. Completing all three triggers Scout graduation and the promotion decree workflow.'
    ].join('\n'));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('zarts_neophyte_trial')
      .setLabel('Neophyte Trial')
      .setStyle(ButtonStyle.Primary)
  );
  return { embeds: [embed], components: [row] };
}

function createAdvancedPanel() {
  const embed = new EmbedBuilder()
    .setTitle('WHITE SCARS — ADVANCED TRIALS')
    .setDescription([
      'Choose an Advanced Trial category.',
      '',
      '**Veteran** — Absolute Siege Trial.',
      '**Bladeguard Veteran** — two separate Absolute Operations.',
      '**Sternguard Veteran** — two separate Absolute Operations.',
      '**Officer Trials** — Sergeant, Veteran Sergeant, Lieutenant or Khan.',
      '**Keshig Trials** — Ebon Keshig and Golden Keshig.'
    ].join('\n'));

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('zarts_advanced_veteran')
      .setLabel('Veteran')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('zarts_advanced_bladeguard')
      .setLabel('Bladeguard Veteran')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('zarts_advanced_sternguard')
      .setLabel('Sternguard Veteran')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('zarts_officer_trials')
      .setLabel('Officer Trials')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('zarts_keshig_trials')
      .setLabel('Keshig Trials')
      .setStyle(ButtonStyle.Primary)
  );

  return { embeds: [embed], components: [row] };
}

function createOfficerTrialMenu() {
  const menu = new StringSelectMenuBuilder()
    .setCustomId('zarts_officer_trial_select')
    .setPlaceholder('Choose an Officer Trial')
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(
      { label: 'Sergeant', value: 'sergeant' },
      { label: 'Veteran Sergeant', value: 'veteran_sergeant' },
      { label: 'Lieutenant', value: 'lieutenant' },
      { label: 'Khan', value: 'khan' }
    );
  return new ActionRowBuilder().addComponents(menu);
}

function createOfficerOperationMenu() {
  const menu = new StringSelectMenuBuilder()
    .setCustomId('zarts_trial_officer_operation_select')
    .setPlaceholder('Choose the Absolute Operation')
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(OPERATION_NAMES.map(operation => ({
      label: operation,
      value: operation
    })));
  return new ActionRowBuilder().addComponents(menu);
}

function createKhanStratagemMenu(availableStratagems) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId('zarts_trial_khan_select')
    .setPlaceholder('Choose an available Khan Trial map')
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(availableStratagems.map(item => ({
      label: item.label,
      value: item.value
    })));
  return new ActionRowBuilder().addComponents(menu);
}

function createOperationTypeMenu(trialCategory) {
  const menu = new StringSelectMenuBuilder()
    .setCustomId(`zarts_trial_operation:${trialCategory}`)
    .setPlaceholder('Choose the Operation type for this submission')
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(
      { label: 'Chaos Operation', value: 'chaos' },
      { label: 'Tyranids Operation', value: 'tyranids' }
    );
  return new ActionRowBuilder().addComponents(menu);
}

function createTrialModal(system, trialKey, operationType = null, eligibilityBypass = false) {
  const components = [];

  if (system === 'neophyte') {
    components.push(
      userField('trial_completers', 'Trial Completers', 1, 2, 'Select one or two Neophytes receiving Trial credit.'),
      selectField('trial_selection', 'Trial Selection', ['Trial 1', 'Trial 2', 'Trial 3'].map((label, index) => ({
        label,
        value: `trial_${index + 1}`
      }))),
      userField('trial_brotherhood_members', 'Brotherhood Members', 1, 2, 'You or another participant must hold NCO rank or above.'),
      evidenceField('Upload Evidence')
    );
  } else if (trialKey === 'veteran') {
    components.push(
      textField('trial_waves', 'Waves Completed', 'Veteran Trial requires at least 20 waves on Absolute Siege.'),
      userField('trial_squad', 'Brotherhood Members', 0, 2, 'The applicant receives Trial credit; other participants do not.'),
      evidenceField()
    );
  } else if (trialKey.startsWith('bladeguard_') || trialKey.startsWith('sternguard_')) {
    components.push(
      selectField('trial_gene_seed', 'Gene Seed', ['Yes', 'No']),
      selectField('trial_armoury_data', 'Armoury Data', ['0', '1', '2', '3']),
      userField('trial_squad', 'Brotherhood Members', 0, 2, 'The applicant receives Trial credit; other participants do not.'),
      evidenceField()
    );
  } else if (trialKey === 'sergeant') {
    if (!OPERATION_NAMES.includes(operationType)) {
      throw new TypeError('Choose a valid Absolute Operation before opening the Sergeant Trial form.');
    }
    components.push(
      textField('trial_incapacitations', 'Incapacitations per Participant', 'Enter one number for each participant, including yourself. Maximum 2 each.', 'Example: 1,0,2'),
      selectField('trial_gene_seed', 'Gene Seed', ['Yes', 'No']),
      selectField('trial_armoury_data', 'Armoury Data', ['0', '1', '2', '3']),
      userField('trial_squad', 'Brotherhood Members', 1, 2, 'Sergeant Trial requires a duo or trio.'),
      evidenceField()
    );
  } else if (trialKey === 'veteran_sergeant') {
    components.push(
      selectField('trial_operation', 'Absolute Chaos Operation', CHAOS_OPERATION_NAMES),
      textField('trial_incapacitations', 'Incapacitations per Participant', 'Enter one number for each participant, including yourself. Maximum 1 each.', 'Example: 1,0,0'),
      userField('trial_squad', 'Brotherhood Members', 2, 2, 'Veteran Sergeant Trial requires a full three-member White Scars team.'),
      evidenceField()
    );
  } else if (trialKey === 'lieutenant') {
    components.push(
      textField('trial_waves', 'Waves Completed', 'Lieutenant Trial requires at least 25 waves on Absolute Siege.'),
      userField('trial_squad', 'Brotherhood Members', 0, 2, 'The applicant must personally complete at least 25 waves.'),
      evidenceField()
    );
  } else if (trialKey.startsWith('khan_')) {
    components.push(
      selectField('trial_stratagem', 'Absolute Stratagem', KHAN_STRATAGEMS.filter(item => item.value === trialKey)),
      selectField('trial_gene_seed', 'Gene Seed', ['Yes', 'No']),
      selectField('trial_armoury_data', 'Armoury Data', ['0', '1', '2', '3']),
      evidenceField()
    );
  } else {
    throw new TypeError('Unknown Trial form.');
  }

  const modal = new ModalBuilder()
    .setCustomId(
      system === 'officer' && trialKey === 'sergeant'
        ? `zarts_trial_submit:${system}:${trialKey}:${operationType}`
        : `zarts_trial_submit:${system}:${trialKey}`
    )
    .setTitle(`${system === 'neophyte' ? 'Neophyte' : system === 'officer' ? 'Officer' : 'Advanced'} Trial Submission`);
  modal.addLabelComponents(...components);
  return modal;
}

function parsePositiveInteger(value, label, minimum = 1) {
  if (!/^\d+$/.test(value)) throw new TypeError(`${label} must be a whole number.`);
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < minimum) {
    throw new TypeError(`${label} must be at least ${minimum}.`);
  }
  return number;
}

function parseIncapacitations(value, participantCount, maximum) {
  const counts = value.split(',').map(item => item.trim());
  if (counts.length !== participantCount || counts.some(item => !/^\d+$/.test(item))) {
    throw new TypeError(`Enter exactly ${participantCount} whole-number incapacitation value(s), separated by commas.`);
  }
  if (counts.some(item => Number(item) > maximum)) {
    throw new TypeError(`Each participant may have no more than ${maximum} incapacitation(s).`);
  }
  return counts.map(Number);
}

function calculateTrialPoints(system, trialKey, details, participantCount) {
  if (system === 'neophyte') return 0;

  if (trialKey === 'veteran' || trialKey === 'lieutenant') {
    return calculateSiegePoints({
      difficulty: 'Absolute',
      wavesCompleted: details.wavesCompleted,
      participantCount
    });
  }

  if (
    trialKey.startsWith('bladeguard_') ||
    trialKey.startsWith('sternguard_') ||
    trialKey === 'sergeant' ||
    trialKey === 'veteran_sergeant'
  ) {
    return calculateOperationsPoints({
      difficulty: 'Absolute',
      geneSeed: details.geneSeed || 'No',
      armouryData: Number.isInteger(details.armouryData) ? details.armouryData : 0,
      participantCount
    });
  }

  if (trialKey.startsWith('khan_')) {
    return calculateStratagemsPoints({
      difficulty: 'Absolute',
      geneSeed: details.geneSeed,
      armouryData: details.armouryData,
      participantCount: 1
    });
  }

  return 0;
}

function getSelectValue(fields, customId) {
  return fields.getStringSelectValues(customId)?.[0] || null;
}

function getSelectedUserList(fields, customId) {
  const selectedUsers = fields.getSelectedUsers(customId);
  return selectedUsers ? [...selectedUsers.values()] : [];
}

function buildTrialDetails(system, trialKey, fields, participantCount, operationSelection = null) {
  if (system === 'neophyte') return {};

  if (trialKey === 'veteran' || trialKey === 'lieutenant') {
    const wavesCompleted = parsePositiveInteger(
      fields.getTextInputValue('trial_waves'),
      'Waves completed',
      trialKey === 'veteran' ? 20 : 25
    );
    return { wavesCompleted, difficulty: 'Absolute', gameMode: 'Siege' };
  }

  if (trialKey.startsWith('bladeguard_') || trialKey.startsWith('sternguard_')) {
    const geneSeed = getSelectValue(fields, 'trial_gene_seed');
    const armouryData = Number(getSelectValue(fields, 'trial_armoury_data'));
    if (!['Yes', 'No'].includes(geneSeed) || !Number.isInteger(armouryData) || armouryData < 0 || armouryData > 3) {
      throw new TypeError('Complete the Gene Seed and Armoury Data fields.');
    }
    return {
      operationType: trialKey.endsWith('_chaos') ? 'Chaos' : 'Tyranids',
      difficulty: 'Absolute',
      geneSeed,
      armouryData
    };
  }

  if (trialKey === 'sergeant' || trialKey === 'veteran_sergeant') {
    const maximum = trialKey === 'sergeant' ? 2 : 1;
    const incapacitations = parseIncapacitations(
      fields.getTextInputValue('trial_incapacitations'),
      participantCount,
      maximum
    );
    const operation = trialKey === 'sergeant'
      ? operationSelection
      : getSelectValue(fields, 'trial_operation');
    if (!operation || (trialKey === 'sergeant' && !OPERATION_NAMES.includes(operation))) {
      throw new TypeError('Select the required Absolute Operation.');
    }
    const details = {
      operation,
      difficulty: 'Absolute',
      incapacitationsPerBrother: incapacitations
    };
    if (trialKey === 'sergeant') {
      const geneSeed = getSelectValue(fields, 'trial_gene_seed');
      const armouryData = Number(getSelectValue(fields, 'trial_armoury_data'));
      if (!['Yes', 'No'].includes(geneSeed) || !Number.isInteger(armouryData) || armouryData < 0 || armouryData > 3) {
        throw new TypeError('Complete the Gene Seed and Armoury Data fields.');
      }
      details.geneSeed = geneSeed;
      details.armouryData = armouryData;
    }
    return details;
  }

  if (trialKey.startsWith('khan_')) {
    const stratagem = getSelectValue(fields, 'trial_stratagem');
    const geneSeed = getSelectValue(fields, 'trial_gene_seed');
    const armouryData = Number(getSelectValue(fields, 'trial_armoury_data'));
    if (stratagem !== trialKey || !['Yes', 'No'].includes(geneSeed) || !Number.isInteger(armouryData)) {
      throw new TypeError('Complete all required Khan Stratagem fields.');
    }
    return {
      stratagem,
      difficulty: 'Absolute',
      geneSeed,
      armouryData,
      solo: true
    };
  }

  throw new TypeError('Unknown Trial form.');
}

async function publishTrialSubmission(interaction, config, system, trialKey, completerIds, participantIds, details, pointsPerApplicant, preparedFiles) {
  const reviewChannelId = system === 'neophyte'
    ? config.channels.neophyteTrialReview
    : config.channels.advancedTrialReview;
  if (!reviewChannelId) throw new Error('The configured Trial review channel is missing.');

  const reviewChannel = await interaction.guild.channels.fetch(reviewChannelId);
  if (!reviewChannel?.isTextBased() || !reviewChannel.isSendable()) {
    throw new Error('The configured Trial review channel is unavailable.');
  }

  // Recover a pending claim if its Discord review card was manually deleted.
  // Keep the original submission and evidence as history; release only its active claim.
  for (const completerId of completerIds) {
    const pending = await getPendingTrialSubmissionForCompleter(
      completerId,
      system,
      trialKey
    );
    if (!pending) continue;

    if (!pending.review_message_id) {
      throw new Error(
        `Member ${completerId} has a pending Trial submission whose review card was never linked. An administrator must resolve that submission first.`
      );
    }

    try {
      const existingMessage = await reviewChannel.messages.fetch(pending.review_message_id);
      if (existingMessage) {
        throw new Error(
          `Member ${completerId} already has a pending submission for this Trial.`
        );
      }
    } catch (error) {
      if (error?.code !== 10008 && error?.status !== 404) throw error;
      await releasePendingTrialCompleter(
        completerId,
        system,
        trialKey,
        pending.id
      );
      console.warn(
        `Released orphaned pending Trial claim for member ${completerId}; review message ${pending.review_message_id} no longer exists.`
      );
    }
  }

  const submissionId = await createTrialSubmission({
    trialSystem: system,
    trialKey,
    submitterId: interaction.user.id,
    completerIds,
    participantIds,
    details,
    pointsPerApplicant,
    evidence: preparedFiles.map(file => ({
      fileName: file.name,
      fileUrl: file.originalUrl,
      contentType: file.contentType,
      fileSize: file.size
    }))
  });

  const brotherhoodMemberIds = participantIds.filter(id => !completerIds.includes(id));
  const completerProgress = {};
  if (system === 'neophyte') {
    for (const userId of completerIds) {
      completerProgress[userId] = (await getTrialKeys(userId, 'neophyte')).size;
    }
  }

  const reviewCard = buildTrialReviewCard({
    submission: {
      id: submissionId,
      trial_system: system,
      trial_key: trialKey,
      submitter_id: interaction.user.id,
      details_json: JSON.stringify(details),
      points_per_applicant: pointsPerApplicant
    },
    completerIds,
    participantIds,
    brotherhoodMemberIds,
    evidence: preparedFiles.map(file => file.name),
    status: 'pending',
    completerProgress
  });

  const message = await reviewChannel.send({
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
    'Trial'
  );

  await updateTrialEvidenceArchive(submissionId, attachedEvidence.map(file => ({
    fileName: file.name,
    fileUrl: file.url,
    attachmentId: file.id,
    contentType: file.contentType,
    fileSize: file.size
  })));
  await attachTrialReviewReferences(submissionId, {
    messageId: message.id,
    evidenceThreadId: null
  });

  await message.react('✅');
  await message.react('❌');

  return submissionId;
}

async function handleTrialModal(interaction, config, permissionPolicy) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const [, system, customTrialKey, operationSelection] = interaction.customId.split(':');
    let trialKey = customTrialKey || null;
    const guild = interaction.guild;
    if (!guild) throw new Error('Trial submissions must be made in the Chapter server.');

    let completerIds = [interaction.user.id];
    let participantIds = [interaction.user.id];
    let brotherhoodMemberIds = [];

    if (system === 'neophyte') {
      const selectedCompleters = getSelectedUserList(interaction.fields, 'trial_completers');
      const selectedBrotherhoodMembers = getSelectedUserList(interaction.fields, 'trial_brotherhood_members');
      if (selectedCompleters.some(user => user.bot) || selectedBrotherhoodMembers.some(user => user.bot)) {
        throw new Error('Bot accounts cannot be Trial participants.');
      }

      completerIds = [...new Set(selectedCompleters.map(user => user.id))];
      brotherhoodMemberIds = [...new Set(selectedBrotherhoodMembers.map(user => user.id))];
      trialKey = getSelectValue(interaction.fields, 'trial_selection');

      if (!['trial_1', 'trial_2', 'trial_3'].includes(trialKey)) {
        throw new Error('Select a valid Neophyte Trial.');
      }
      if (completerIds.length < 1 || completerIds.length > 2) {
        throw new Error('Select one or two Trial Completers.');
      }
      if (brotherhoodMemberIds.length < 1 || brotherhoodMemberIds.length > 2) {
        throw new Error('Select one or two Brotherhood Members.');
      }
      if (completerIds.some(id => brotherhoodMemberIds.includes(id))) {
        throw new Error('Trial Completers and Brotherhood Members must be different people.');
      }

      participantIds = [...completerIds, ...brotherhoodMemberIds];
      if (participantIds.length > 3) {
        throw new Error('The combined Trial squad cannot exceed three participants.');
      }
    } else if (!trialKey?.startsWith('khan_')) {
      const squad = getSelectedUserList(interaction.fields, 'trial_squad');
      if (squad.some(user => user.bot)) throw new Error('Bot accounts cannot be Trial participants.');
      participantIds = [...new Set([interaction.user.id, ...squad.map(user => user.id)])];
    }

    if (participantIds.length > 3) throw new Error('A Trial squad cannot exceed three participants.');

    const submitterMember = await guild.members.fetch(interaction.user.id);
    if (!submitterMember || submitterMember.user.bot) {
      throw new Error('The submitter must be an active human server member.');
    }
    await ensureMemberFromDiscord(submitterMember, config);

    const members = [];
    for (const userId of participantIds) {
      const member = await guild.members.fetch(userId);
      if (!member || member.user.bot) throw new Error('All Trial participants must be active human server members.');
      members.push(member);
      await ensureMemberFromDiscord(member, config);
    }

    const existingKeys = await getTrialKeys(interaction.user.id, system);
    if (system !== 'neophyte' && existingKeys.has(trialKey)) {
      throw new Error('This Trial has already been approved for your record.');
    }
    if (system === 'neophyte') {
      for (const completerId of completerIds) {
        const keys = await getTrialKeys(completerId, 'neophyte');
        if (keys.has(trialKey)) throw new Error(`<@${completerId}> has already completed this Neophyte Trial.`);
      }

      brotherhoodMemberIds = participantIds.filter(id => !completerIds.includes(id));
      const hasNcoOrAboveParticipant = [submitterMember, ...members]
        .some(member => permissionPolicy.canReviewNeophyteTrial(member));
      if (!hasNcoOrAboveParticipant) {
        throw new Error('At least one Neophyte Trial participant, including the submitter, must hold NCO rank or above.');
      }
    }

    if (system === 'advanced') {
      const eligibilityKey = trialKey.startsWith('bladeguard_')
        ? 'bladeguard_veteran'
        : trialKey.startsWith('sternguard_')
          ? 'sternguard_veteran'
          : trialKey;
      const eligibility = await checkAdvancedTrialEligibility(
        interaction.user.id,
        eligibilityKey,
        config.rankRoles,
        [...members[0].roles.cache.keys()]
      );
      const submitterMember = await interaction.guild.members.fetch(interaction.user.id);
      const eligibilityBypass = permissionPolicy.canBypassAdvancedTrialEligibility(submitterMember);
      if (!eligibility.eligible && !eligibilityBypass) {
        throw new Error(`Not eligible. Current rank: ${eligibility.currentRank || 'none'}; required rank: ${eligibility.requiredRank}; current AAR Points: ${eligibility.currentPoints}; required AAR Points: ${eligibility.requiredPoints}.`);
      }
    }

    if (system === 'officer') {
      const eligibilityKey = trialKey.startsWith('khan_') ? 'khan' : trialKey;
      const submitterMember = await interaction.guild.members.fetch(interaction.user.id);
      const eligibility = await checkOfficerTrialEligibility(
        interaction.user.id,
        eligibilityKey,
        config.rankRoles,
        [...submitterMember.roles.cache.keys()]
      );
      const eligibilityBypass = permissionPolicy.canBypassAdvancedTrialEligibility(submitterMember);
      if (!eligibility.eligible && !eligibilityBypass) {
        throw new Error(`Not eligible. Current rank: ${eligibility.currentRank || 'none'}; required rank: ${eligibility.requiredRank}; current AAR Points: ${eligibility.currentPoints}; required AAR Points: ${eligibility.requiredPoints}.`);
      }
    }

    if (trialKey === 'sergeant' && participantIds.length < 2) {
      throw new Error('Sergeant Trial requires a duo or trio squad.');
    }
    if (trialKey === 'sergeant' || trialKey === 'veteran_sergeant') {
      if (trialKey === 'veteran_sergeant' && participantIds.length !== 3) {
        throw new Error('Veteran Sergeant Trial requires exactly three squad members.');
      }
      const whiteScarsRoleId = config.rankRoles.whiteScars;
      if (!whiteScarsRoleId || members.some(member => !member.roles.cache.has(whiteScarsRoleId))) {
        throw new Error(`Every member of a ${trialKey === 'sergeant' ? 'Sergeant' : 'Veteran Sergeant'} Trial squad must hold the White Scars role.`);
      }
    }

    const details = buildTrialDetails(
      system,
      trialKey,
      interaction.fields,
      participantIds.length,
      operationSelection
    );
    if (trialKey === 'veteran' && details.wavesCompleted < 20) {
      throw new Error('Veteran Trial requires at least 20 waves.');
    }
    if (trialKey === 'lieutenant' && details.wavesCompleted < 25) {
      throw new Error('Lieutenant Trial requires at least 25 waves.');
    }

    const points = calculateTrialPoints(system, trialKey, details, participantIds.length);
    const preparedFiles = await prepareEvidenceFiles(interaction.fields.getUploadedFiles('trial_evidence'));
    const submissionId = await publishTrialSubmission(
      interaction,
      config,
      system,
      trialKey,
      completerIds,
      participantIds,
      details,
      points,
      preparedFiles
    );

    if (system === 'neophyte') {
      const neophyteRoleId = config.rankRoles.neophyte;
      const discrepancies = [];
      for (const completerId of completerIds) {
        const completer = members.find(member => member.id === completerId);
        if (neophyteRoleId && completer && !completer.roles.cache.has(neophyteRoleId)) {
          discrepancies.push({
            userId: completerId,
            reason: 'Trial Completer does not currently have the Neophyte role.'
          });
        }
      }
      for (const brotherhoodMemberId of brotherhoodMemberIds) {
        const brotherhoodMember = members.find(member => member.id === brotherhoodMemberId);
        if (neophyteRoleId && brotherhoodMember?.roles.cache.has(neophyteRoleId)) {
          discrepancies.push({
            userId: brotherhoodMemberId,
            reason: 'Brotherhood Member currently has the Neophyte role and is ineligible for the 2 Saga Point reward if that remains true at approval.'
          });
        }
      }

      if (discrepancies.length && config.channels.ncoReview) {
        try {
          const ncoChannel = await guild.channels.fetch(config.channels.ncoReview);
          if (ncoChannel?.isTextBased() && ncoChannel.isSendable()) {
            for (const discrepancy of discrepancies) {
              const alert = new EmbedBuilder()
                .setTitle('Neophyte Trial — Eligibility Discrepancy')
                .setDescription(`Submission ID: **${submissionId}**`)
                .addFields(
                  { name: 'Affected Member', value: `<@${discrepancy.userId}>`, inline: true },
                  { name: 'Discrepancy', value: discrepancy.reason, inline: true }
                );
              await ncoChannel.send({ embeds: [alert] });
            }
          }
        } catch (error) {
          console.error('Could not send Neophyte Trial discrepancy alert:', error);
        }
      }
    }

    await interaction.editReply({
      content: `Trial submission #${submissionId} has been sent for review. Trial progress and any AAR Points are recorded only after approval.`
    });
  } catch (error) {
    console.error('Trial submission failed:', error);
    await interaction.editReply({
      content: `Your Trial submission could not be completed: ${error.message}`
    });
  }
}


function createKeshigTrialMenu() {
  const menu = new StringSelectMenuBuilder()
    .setCustomId('zarts_keshig_trial_select')
    .setPlaceholder('Choose a Keshig Trial')
    .setMinValues(1)
    .setMaxValues(1)
    .addOptions(
      { label: 'Ebon Keshig', value: 'ebon_keshig' },
      { label: 'Golden Keshig', value: 'golden_keshig' }
    );
  return new ActionRowBuilder().addComponents(menu);
}

function createKeshigCompleterMenu(trialKey) {
  const menu = new UserSelectMenuBuilder()
    .setCustomId(`zarts_keshig_completers:${trialKey}`)
    .setPlaceholder('Select the Trial Completers')
    .setMinValues(1)
    .setMaxValues(3)
    .setRequired(true);
  return new ActionRowBuilder().addComponents(menu);
}

function createKeshigBrotherhoodMenu(draftToken) {
  const menu = new UserSelectMenuBuilder()
    .setCustomId(`zarts_keshig_brotherhood:${draftToken}`)
    .setPlaceholder('Select up to 2 Brotherhood Members')
    .setMinValues(0)
    .setMaxValues(2);
  return new ActionRowBuilder().addComponents(menu);
}

function createKeshigModal(trialKey, draftToken) {
  const components = [];
  if (trialKey === 'ebon_keshig') {
    components.push(
      selectField('keshig_game_mode', 'PvP Game Mode', ['Capture and Control', 'Seize Ground', 'Annihilation']),
      selectField('keshig_result', 'Match Result', ['Victory', 'Defeat']),
      evidenceField('Upload Evidence')
    );
  } else if (trialKey === 'golden_keshig') {
    components.push(
      selectField('keshig_map', 'Map Selection', OPERATION_NAMES),
      selectField('keshig_gene_seed', 'Gene Seed', ['Yes', 'No']),
      selectField('keshig_armoury_data', 'Armoury Data', ['0', '1', '2', '3']),
      evidenceField('Upload Evidence')
    );
  } else {
    throw new TypeError('Unknown Keshig Trial.');
  }
  const modal = new ModalBuilder()
    .setCustomId(`zarts_keshig_submit:${trialKey}:${draftToken}`)
    .setTitle(trialKey === 'ebon_keshig' ? 'Ebon Keshig Trial' : 'Golden Keshig Trial');
  modal.addLabelComponents(...components);
  return modal;
}

async function handleKeshigModal(interaction, config, permissionPolicy) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  let submissionId = null;
  try {
    const [, trialKey, draftToken] = interaction.customId.split(':');
    if (!['ebon_keshig', 'golden_keshig'].includes(trialKey) || !draftToken) {
      throw new Error('The Keshig Trial selection is invalid. Start again from the Keshig Trials panel.');
    }
    const draft = await getKeshigSubmissionDraft(draftToken, interaction.user.id);
    if (!draft || draft.trial_key !== trialKey) {
      throw new Error('This Keshig form expired. Start again from the Keshig Trials panel.');
    }
    const completerIds = draft.completerIds;
    const submitter = await interaction.guild.members.fetch(interaction.user.id);
    if (!submitter || submitter.user.bot) throw new Error('The submitter must be an active human server member.');
    await ensureMemberFromDiscord(submitter, config);
    const eligibility = await checkKeshigTrialEligibility(
      interaction.user.id, trialKey, config.rankRoles, [...submitter.roles.cache.keys()]
    );
    const eligibilityBypass = permissionPolicy.canBypassKeshigTrialEligibility(submitter);
    if (!eligibility.eligible && !eligibilityBypass) {
      throw new Error(`Not eligible for ${eligibility.trialName}. Required rank: ${eligibility.requiredRank}; current rank: ${eligibility.currentRank}; required AAR Points: ${eligibility.requiredPoints}; current AAR Points: ${eligibility.currentPoints}.`);
    }

    const participantIds = [...new Set([interaction.user.id, ...draft.brotherhoodMemberIds])];
    if (participantIds.length > 3) throw new Error('A Keshig squad cannot exceed three participants.');
    if (completerIds.some(id => !participantIds.includes(id))) {
      throw new Error('Every Trial Completer must also be included as a participant. Select them under Brotherhood Members, unless you are selecting yourself.');
    }

    for (const userId of participantIds) {
      const member = userId === interaction.user.id ? submitter : await interaction.guild.members.fetch(userId);
      if (!member || member.user.bot) throw new Error('All participants must be active human server members.');
      await ensureMemberFromDiscord(member, config);
    }

    const details = trialKey === 'ebon_keshig'
      ? {
          gameMode: getSelectValue(interaction.fields, 'keshig_game_mode'),
          result: getSelectValue(interaction.fields, 'keshig_result')
        }
      : {
          mapName: getSelectValue(interaction.fields, 'keshig_map'),
          geneSeed: getSelectValue(interaction.fields, 'keshig_gene_seed'),
          armouryData: Number(getSelectValue(interaction.fields, 'keshig_armoury_data')),
          difficulty: 'Absolute'
        };
    if (trialKey === 'golden_keshig' &&
        (!OPERATION_NAMES.includes(details.mapName) ||
         !['Yes', 'No'].includes(details.geneSeed) ||
         !Number.isInteger(details.armouryData) || details.armouryData < 0 || details.armouryData > 3)) {
      throw new Error('Complete all Golden Keshig fields with valid selections.');
    }
    if (trialKey === 'ebon_keshig' &&
        (!['Capture and Control', 'Seize Ground', 'Annihilation'].includes(details.gameMode) ||
         !['Victory', 'Defeat'].includes(details.result))) {
      throw new Error('Complete all Ebon Keshig fields with valid selections.');
    }

    const reviewChannelId = config.channels.advancedTrialReview;
    if (!reviewChannelId) throw new Error('The configured Trial review channel is missing.');
    const reviewChannel = await interaction.guild.channels.fetch(reviewChannelId);
    if (!reviewChannel?.isTextBased() || !reviewChannel.isSendable()) {
      throw new Error('The configured Trial review channel is unavailable.');
    }

    const preparedFiles = await prepareEvidenceFiles(interaction.fields.getUploadedFiles('trial_evidence'));
    submissionId = await createKeshigSubmission({
      trialKey, submitterId: interaction.user.id, completerIds, participantIds, details,
      evidence: preparedFiles.map(file => ({
        fileName: file.name, fileUrl: file.originalUrl,
        contentType: file.contentType, fileSize: file.size
      }))
    });

    await deleteKeshigSubmissionDraft(draftToken, interaction.user.id);

    const card = buildTrialReviewCard({
      submission: {
        id: submissionId, trial_system: 'keshig', trial_key: trialKey,
        submitter_id: interaction.user.id, details_json: JSON.stringify(details),
        points_per_applicant: 0
      },
      completerIds, participantIds,
      brotherhoodMemberIds: draft.brotherhoodMemberIds,
      evidence: preparedFiles.map(file => file.name),
      status: 'pending'
    });
    const message = await reviewChannel.send({
      flags: MessageFlags.IsComponentsV2,
      components: [card],
      files: preparedFiles.map(file => new AttachmentBuilder(file.buffer, { name: file.name })),
      allowedMentions: { parse: [] }
    });
    await attachKeshigReviewMessage(submissionId, message.id);
    const archived = await fetchReviewEvidenceAttachments(reviewChannel, message, preparedFiles, 'Keshig Trial');
    await updateKeshigEvidence(submissionId, archived.map(file => ({
      fileName: file.name, fileUrl: file.url, attachmentId: file.id,
      contentType: file.contentType, fileSize: file.size
    })));
    await message.react('✅');
    await message.react('❌');
    await interaction.editReply({ content: `Keshig Trial submission #${submissionId} has been sent for NCO+ review. Progress is recorded only after approval.` });
  } catch (error) {
    if (submissionId !== null) {
      await discardUnlinkedKeshigSubmission(submissionId).catch(cleanupError => {
        console.error('Could not clean up unlinked Keshig Trial submission:', cleanupError);
      });
    }
    console.error('Keshig Trial submission failed:', error);
    await interaction.editReply({ content: `Your Keshig Trial could not be submitted: ${error.message}` });
  }
}

function registerTrialInteractions(client, config, permissionPolicy) {
  registerInteractionHandler(client, async interaction => {
    try {
      if (interaction.isChatInputCommand()) {
        const panelCommands = [
          'neophyte-trials-panel',
          'advanced-trials-panel'
        ];
        if (!panelCommands.includes(interaction.commandName)) return;
        if (!isCommandAllowed(interaction, permissionPolicy)) {
          await denyInteraction(interaction);
          return;
        }

        const isNeophyte = interaction.commandName === 'neophyte-trials-panel';
        const channelId = isNeophyte
          ? config.channels.neophyteTrialPanel
          : config.channels.advancedTrialPanel;
        if (!channelId) {
          await interaction.reply({
            content: 'The configured Trial panel channel is missing.',
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        const channel = await interaction.guild.channels.fetch(channelId);
        if (!channel?.isTextBased() || !channel.isSendable()) {
          await interaction.reply({
            content: 'The configured Trial panel channel is unavailable.',
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        const panel = isNeophyte ? createNeophytePanel() : createAdvancedPanel();
        await channel.send(panel);
        await interaction.reply({
          content: `The ${isNeophyte ? 'Neophyte' : 'Advanced'} Trial panel was published in <#${channelId}>.`,
          flags: MessageFlags.Ephemeral
        });
        return;
      }

      if (interaction.isButton()) {
        if (interaction.customId === 'zarts_neophyte_trial') {
          await interaction.showModal(createTrialModal('neophyte', 'select'));
          return;
        }

        if (interaction.customId === 'zarts_keshig_trials') {
          await interaction.reply({
            content: '**Choose a Keshig Trial**',
            components: [createKeshigTrialMenu()],
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        if (interaction.customId === 'zarts_officer_trials') {
          await interaction.reply({
            content: '**Choose an Officer Trial**',
            components: [createOfficerTrialMenu()],
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        const advancedButtons = {
          zarts_advanced_veteran: 'veteran',
          zarts_advanced_bladeguard: 'bladeguard_veteran',
          zarts_advanced_sternguard: 'sternguard_veteran'
        };
        const selection = advancedButtons[interaction.customId];
        if (!selection) return;

        const member = await interaction.guild.members.fetch(interaction.user.id);
        const eligibility = await checkAdvancedTrialEligibility(
          interaction.user.id,
          selection,
          config.rankRoles,
          [...member.roles.cache.keys()]
        );
        const eligibilityBypass = permissionPolicy.canBypassAdvancedTrialEligibility(member);
        if (!eligibility.eligible && !eligibilityBypass) {
          await interaction.reply({
            content: `**Not eligible for ${eligibility.trialName}.**\nRequired rank: ${eligibility.requiredRank}\nCurrent rank: ${eligibility.currentRank}\nRequired AAR Points: ${eligibility.requiredPoints}\nCurrent AAR Points: ${eligibility.currentPoints}`,
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        const eligibilityNote = !eligibility.eligible && eligibilityBypass
          ? '\n\nEligibility override: rank and AAR Point requirements bypassed. Evidence requirements and review still apply.'
          : '';

        if (selection === 'bladeguard_veteran' || selection === 'sternguard_veteran') {
          await interaction.reply({
            content: `**${eligibility.trialName}** — choose which of the two separate Absolute Operations you are submitting.${eligibilityNote}`,
            components: [createOperationTypeMenu(selection)],
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        await interaction.showModal(createTrialModal('advanced', selection, null, eligibilityBypass));
        return;
      }

      if (interaction.isUserSelectMenu() && interaction.customId.startsWith('zarts_keshig_completers:')) {
          const trialKey = interaction.customId.split(':')[1];
          const selected = [...interaction.users.values()];
          if (selected.some(user => user.bot) || selected.length < 1 || selected.length > 3) {
            await interaction.reply({ content: 'Select one to three human Trial Completers.', flags: MessageFlags.Ephemeral });
            return;
          }
          const member = await interaction.guild.members.fetch(interaction.user.id);
          await ensureMemberFromDiscord(member, config);
          const eligibility = await checkKeshigTrialEligibility(
            interaction.user.id, trialKey, config.rankRoles, [...member.roles.cache.keys()]
          );
          if (!eligibility.eligible) {
            await interaction.reply({ content: `Not eligible. Required rank: ${eligibility.requiredRank}; required AAR Points: ${eligibility.requiredPoints}; current AAR Points: ${eligibility.currentPoints}.`, flags: MessageFlags.Ephemeral });
            return;
          }
          const draftToken = await createKeshigSubmissionDraft({
            userId: interaction.user.id,
            trialKey,
            completerIds: selected.map(user => user.id)
          });
          await interaction.reply({
            content: `**Trial Completers:** ${selected.map(user => `<@${user.id}>`).join(', ')}\\nNow select the Brotherhood Members who participated. The submitter is included automatically. Any selected Trial Completer must be included here unless they are the submitter.`,
            components: [createKeshigBrotherhoodMenu(draftToken)],
            flags: MessageFlags.Ephemeral
          });
          return;
        }

      if (interaction.isUserSelectMenu() && interaction.customId.startsWith('zarts_keshig_brotherhood:')) {
        const draftToken = interaction.customId.split(':')[1];
        const draft = await getKeshigSubmissionDraft(draftToken, interaction.user.id);
        if (!draft) {
          await interaction.reply({ content: 'This Keshig selection expired. Start again from the Keshig Trials panel.', flags: MessageFlags.Ephemeral });
          return;
        }
        const selected = [...interaction.users.values()];
        if (selected.some(user => user.bot) || selected.length > 2) {
          await interaction.reply({ content: 'Select up to two human Brotherhood Members.', flags: MessageFlags.Ephemeral });
          return;
        }
        if (selected.some(user => user.id === interaction.user.id)) {
          await interaction.reply({ content: 'You are automatically included as a participant. Do not select yourself under Brotherhood Members.', flags: MessageFlags.Ephemeral });
          return;
        }
        const participantIds = [...new Set([interaction.user.id, ...selected.map(user => user.id)])];
        if (draft.completerIds.some(id => !participantIds.includes(id))) {
          await interaction.reply({ content: 'Every Trial Completer must also be a participant. Include each selected Trial Completer under Brotherhood Members, unless you selected yourself as a Trial Completer.', flags: MessageFlags.Ephemeral });
          return;
        }
        const submitter = await interaction.guild.members.fetch(interaction.user.id);
        const eligibility = await checkKeshigTrialEligibility(
          interaction.user.id, draft.trial_key, config.rankRoles, [...submitter.roles.cache.keys()]
        );
        const eligibilityBypass = permissionPolicy.canBypassKeshigTrialEligibility(submitter);
        if (!eligibility.eligible && !eligibilityBypass) {
          await interaction.reply({ content: `Not eligible. Required rank: ${eligibility.requiredRank}; required AAR Points: ${eligibility.requiredPoints}; current AAR Points: ${eligibility.currentPoints}.`, flags: MessageFlags.Ephemeral });
          return;
        }
        await updateKeshigSubmissionDraftMembers(draftToken, interaction.user.id, selected.map(user => user.id));
        await interaction.showModal(createKeshigModal(draft.trial_key, draftToken));
        return;
      }

      if (interaction.isStringSelectMenu()) {
        if (interaction.customId === 'zarts_keshig_trial_select') {
          const trialKey = interaction.values[0];
          if (!['ebon_keshig', 'golden_keshig'].includes(trialKey)) {
            await interaction.reply({ content: 'Choose a valid Keshig Trial.', flags: MessageFlags.Ephemeral });
            return;
          }
          const member = await interaction.guild.members.fetch(interaction.user.id);
          await ensureMemberFromDiscord(member, config);
          const eligibility = await checkKeshigTrialEligibility(
            interaction.user.id, trialKey, config.rankRoles, [...member.roles.cache.keys()]
          );
          const eligibilityBypass = permissionPolicy.canBypassKeshigTrialEligibility(member);
          if (!eligibility.eligible && !eligibilityBypass) {
            await interaction.reply({
              content: `**Not eligible for ${eligibility.trialName}.**\\nRequired rank: ${eligibility.requiredRank}\\nCurrent rank: ${eligibility.currentRank}\\nRequired AAR Points: ${eligibility.requiredPoints}\\nCurrent AAR Points: ${eligibility.currentPoints}`,
              flags: MessageFlags.Ephemeral
            });
            return;
          }
          const eligibilityNote = !eligibility.eligible && eligibilityBypass
            ? '\\n\\nEligibility override: rank and AAR Point requirements bypassed. Evidence requirements and NCO+ review still apply.'
            : '';
          await interaction.reply({
            content: `**${eligibility.trialName}** — select the Trial Completers. You must select yourself explicitly if you are receiving progress.` + eligibilityNote,
            components: [createKeshigCompleterMenu(trialKey)],
            flags: MessageFlags.Ephemeral
          });
          return;
        }

        if (interaction.customId.startsWith('zarts_trial_operation:')) {
          const category = interaction.customId.split(':')[1];
          const operationType = interaction.values[0];
          const trialKey = `${category === 'bladeguard_veteran' ? 'bladeguard' : 'sternguard'}_${operationType}`;
          const existingKeys = await getTrialKeys(interaction.user.id, 'advanced');
          if (existingKeys.has(trialKey)) {
            await interaction.reply({
              content: 'That Operation has already been approved in your Trial record. Submit the other Operation if it remains outstanding.',
              flags: MessageFlags.Ephemeral
            });
            return;
          }

          const submitterMember = await interaction.guild.members.fetch(interaction.user.id);
          const eligibility = await checkAdvancedTrialEligibility(
            interaction.user.id,
            category,
            config.rankRoles,
            [...submitterMember.roles.cache.keys()]
          );
          const eligibilityBypass = permissionPolicy.canBypassAdvancedTrialEligibility(submitterMember);
          if (!eligibility.eligible && !eligibilityBypass) {
            await interaction.reply({
              content: `Not eligible for ${eligibility.trialName}. Current rank: ${eligibility.currentRank}; required rank: ${eligibility.requiredRank}; current AAR Points: ${eligibility.currentPoints}; required AAR Points: ${eligibility.requiredPoints}.`,
              flags: MessageFlags.Ephemeral
            });
            return;
          }

          await interaction.showModal(createTrialModal('advanced', trialKey, operationType, eligibilityBypass));
          return;
        }

        if (interaction.customId === 'zarts_officer_trial_select') {
          const selection = interaction.values[0];
          const submitterMember = await interaction.guild.members.fetch(interaction.user.id);
          const eligibility = await checkOfficerTrialEligibility(
            interaction.user.id,
            selection,
            config.rankRoles,
            [...submitterMember.roles.cache.keys()]
          );
          const eligibilityBypass = permissionPolicy.canBypassAdvancedTrialEligibility(submitterMember);
          if (!eligibility.eligible && !eligibilityBypass) {
            await interaction.reply({
              content: `**Not eligible for ${eligibility.trialName}.**\nRequired rank: ${eligibility.requiredRank}\nCurrent rank: ${eligibility.currentRank}\nRequired AAR Points: ${eligibility.requiredPoints}\nCurrent AAR Points: ${eligibility.currentPoints}`,
              flags: MessageFlags.Ephemeral
            });
            return;
          }

          const eligibilityNote = !eligibility.eligible && eligibilityBypass
            ? '\n\nEligibility override: rank and AAR Point requirements bypassed. Evidence requirements and review still apply.'
            : '';

          if (selection === 'sergeant') {
            await interaction.reply({
              content: '**Sergeant Trial** — choose the Absolute Operation.' + eligibilityNote,
              components: [createOfficerOperationMenu()],
              flags: MessageFlags.Ephemeral
            });
            return;
          }

          if (selection === 'khan') {
            const keys = await getTrialKeys(interaction.user.id, 'officer');
            const availableStratagems = KHAN_STRATAGEMS.filter(item => !keys.has(item.value));
            if (availableStratagems.length === 0) {
              await interaction.reply({
                content: 'All four Khan Stratagem Trials have already been approved.' + eligibilityNote,
                flags: MessageFlags.Ephemeral
              });
              return;
            }
            await interaction.reply({
              content: '**Khan Trial** — choose one of the available maps.' + eligibilityNote,
              components: [createKhanStratagemMenu(availableStratagems)],
              flags: MessageFlags.Ephemeral
            });
            return;
          }

          await interaction.showModal(createTrialModal('officer', selection, null, eligibilityBypass));
          return;
        }

        if (interaction.customId === 'zarts_trial_khan_select') {
          const trialKey = interaction.values[0];
          if (!KHAN_STRATAGEMS.some(item => item.value === trialKey)) {
            await interaction.reply({
              content: 'Choose a valid Khan Trial map.',
              flags: MessageFlags.Ephemeral
            });
            return;
          }
          const approvedKeys = await getTrialKeys(interaction.user.id, 'officer');
          if (approvedKeys.has(trialKey)) {
            await interaction.reply({
              content: 'That Khan Trial map has already been approved and is no longer available.',
              flags: MessageFlags.Ephemeral
            });
            return;
          }

          const submitterMember = await interaction.guild.members.fetch(interaction.user.id);
          const eligibility = await checkOfficerTrialEligibility(
            interaction.user.id,
            'khan',
            config.rankRoles,
            [...submitterMember.roles.cache.keys()]
          );
          const eligibilityBypass = permissionPolicy.canBypassAdvancedTrialEligibility(submitterMember);
          if (!eligibility.eligible && !eligibilityBypass) {
            await interaction.reply({
              content: 'Not eligible for Khan. Current rank: ' + eligibility.currentRank +
                '; required rank: ' + eligibility.requiredRank +
                '; current AAR Points: ' + eligibility.currentPoints +
                '; required AAR Points: ' + eligibility.requiredPoints + '.',
              flags: MessageFlags.Ephemeral
            });
            return;
          }
          await interaction.showModal(createTrialModal('officer', trialKey, null, eligibilityBypass));
          return;
        }

        if (interaction.customId === 'zarts_trial_officer_operation_select') {
          const operation = interaction.values[0];
          const submitterMember = await interaction.guild.members.fetch(interaction.user.id);
          const eligibility = await checkOfficerTrialEligibility(
            interaction.user.id,
            'sergeant',
            config.rankRoles,
            [...submitterMember.roles.cache.keys()]
          );
          const eligibilityBypass = permissionPolicy.canBypassAdvancedTrialEligibility(submitterMember);
          if (!eligibility.eligible && !eligibilityBypass) {
            await interaction.reply({
              content: `Not eligible for Sergeant. Current rank: ${eligibility.currentRank}; required rank: ${eligibility.requiredRank}; current AAR Points: ${eligibility.currentPoints}; required AAR Points: ${eligibility.requiredPoints}.`,
              flags: MessageFlags.Ephemeral
            });
            return;
          }
          await interaction.showModal(createTrialModal('officer', 'sergeant', operation, eligibilityBypass));
          return;
        }
      }

      if (interaction.isModalSubmit() && interaction.customId.startsWith('zarts_keshig_submit:')) {
        await handleKeshigModal(interaction, config, permissionPolicy);
        return;
      }

      if (interaction.isModalSubmit() && interaction.customId.startsWith('zarts_trial_submit:')) {
        await handleTrialModal(interaction, config, permissionPolicy);
      }
    } catch (error) {
      console.error('Trial interaction failed:', error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({
          content: 'The Trial interaction could not be completed. Please try again.',
          flags: MessageFlags.Ephemeral
        }).catch(() => {});
      }
    }
  });
}

module.exports = {
  createNeophytePanel,
  createAdvancedPanel,
  createTrialModal,
  createKhanStratagemMenu,
  createKeshigTrialMenu,
  createKeshigCompleterMenu,
  createKeshigBrotherhoodMenu,
  createKeshigModal,
  getSelectedUserList,
  registerTrialInteractions
};
