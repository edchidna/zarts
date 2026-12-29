'use strict';

const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder
} = require('discord.js');
const {
  OPERATIONS_DIFFICULTY_POINTS,
  STRATAGEMS_DIFFICULTY_POINTS,
  SIEGE_DIFFICULTY_POINTS,
  PVP_RESULT_POINTS
} = require('../features/aar/scoring');

function formatPoints(value) {
  const points = Number(value || 0);
  return Number.isInteger(points) ? String(points) : String(Number(points.toFixed(1)));
}

function formatTimestamp(value) {
  if (!value) return 'Unknown';
  const normalized = String(value).includes('T')
    ? String(value)
    : String(value).replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  return Number.isNaN(date.getTime())
    ? String(value)
    : `<t:${Math.floor(date.getTime() / 1000)}:F>`;
}

function parseJson(value, fallback = {}) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function displayValue(value) {
  if (value === null || value === undefined || value === '') return 'Not specified';
  if (Array.isArray(value)) return value.map(displayValue).join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function buildEvidenceGallery(evidence, label) {
  if (!Array.isArray(evidence) || evidence.length < 1 || evidence.length > 6) {
    throw new Error(`Expected 1–6 ${label} gallery items, received ${evidence?.length || 0}.`);
  }

  const items = evidence.map((item, index) => {
    const fileName = typeof item === 'string' ? item : item?.name || item?.fileName;
    const mediaUrl = typeof item === 'string'
      ? `attachment://${fileName}`
      : item?.url || item?.fileUrl || (fileName ? `attachment://${fileName}` : null);
    if (!fileName || !mediaUrl) {
      throw new Error(`Invalid ${label} evidence item ${index + 1}.`);
    }
    return new MediaGalleryItemBuilder()
      .setURL(mediaUrl)
      .setDescription(`Original evidence ${index + 1}: ${fileName}`);
  });

  return new MediaGalleryBuilder().addItems(items);
}

function statusLabel(status) {
  if (status === 'approved') return 'APPROVED';
  if (status === 'rejected') return 'REJECTED';
  if (status === 'flagged') return 'PENDING REVIEW — FLAGGED';
  return 'PENDING REVIEW';
}

function createCard(title, status, sections, evidence, evidenceTitle, reviewResult) {
  const container = new ContainerBuilder()
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`# ZARTS // ${title}\n## ${statusLabel(status)}`)
    )
    .addSeparatorComponents(new SeparatorBuilder());

  for (const section of sections) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(section)
    );
  }

  container
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`### ${evidenceTitle}`)
    )
    .addMediaGalleryComponents(buildEvidenceGallery(evidence, evidenceTitle));

  if (reviewResult) {
    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(`### Review Result\n${reviewResult}`)
      );
  }

  return container;
}

function buildAarReviewCard({ report, participantIds, evidence, status = 'pending', reviewResult = null }) {
  const details = parseJson(report.details_json);
  const mode = String(report.game_mode || details.mode || 'AAR');
  const modeKey = mode.toLowerCase();
  const modeLabels = {
    operations: 'Operations',
    stratagems: 'Stratagems',
    siege: 'Siege',
    pvp: 'PVP'
  };
  const modeLabel = modeLabels[modeKey] || mode;
  const pointsLabel = status === 'approved'
    ? 'AAR Points Awarded Per Participant'
    : status === 'rejected'
      ? 'Submitted AAR Points (Not Awarded) Per Participant'
      : 'Provisional AAR Points Per Participant';

  const missionLines = [];
  const participantCount = participantIds.length;
  const brotherhoodBonus = participantCount > 1 ? 1 : 0;
  const doubleAar = Boolean(details.doubleAarApplied ?? report.double_aar_applied);
  const multiplier = doubleAar ? 2 : 1;
  const addCommonTotal = () => {
    missionLines.push(`**Brotherhood Bonus:** +${formatPoints(brotherhoodBonus)}`);
    missionLines.push(`**${pointsLabel}:** ${formatPoints(report.points_per_participant)}`);
  };

  // Pending cards follow Servitor's concise review layout while retaining
  // Zarts terminology. Approved/rejected cards keep their existing breakdown.
  if (status === 'pending') {
    if (modeKey === 'operations') {
      missionLines.push(`**Operation:** ${displayValue(details.operation || report.operation_name)}`);
      missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
      missionLines.push(`**Gene Seed:** ${displayValue(details.geneSeed)}`);
      missionLines.push(`**Armoury Data:** ${displayValue(details.armouryData)}`);
      missionLines.push(`**${pointsLabel}:** ${formatPoints(report.points_per_participant)}`);
    } else if (modeKey === 'stratagems') {
      missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
      missionLines.push(`**Gene Seed:** ${displayValue(details.geneSeed)}`);
      missionLines.push(`**Armoury Data:** ${displayValue(details.armouryData)}`);
      missionLines.push(`**${pointsLabel}:** ${formatPoints(report.points_per_participant)}`);
    } else if (modeKey === 'siege') {
      const waves = Number(details.wavesCompleted ?? details.waves);
      const countedWaves = Number.isFinite(waves) ? Math.floor(waves / 5) * 5 : 0;
      const base = Math.floor(countedWaves / 5) *
        (SIEGE_DIFFICULTY_POINTS[details.difficulty || report.difficulty] || 0);
      missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
      missionLines.push(`**Waves Completed:** ${displayValue(details.wavesCompleted ?? details.waves)}`);
      missionLines.push(`**Waves Counted for Scoring:** ${countedWaves}`);
      missionLines.push(`**Base AAR Points:** ${formatPoints(base * multiplier)} pts`);
      missionLines.push(`**Brotherhood Bonus:** +${formatPoints(brotherhoodBonus)} pts`);
      missionLines.push(`**${pointsLabel}:** ${formatPoints(report.points_per_participant)}`);
    } else if (modeKey === 'pvp') {
      missionLines.push(`**PVP Game Mode:** ${displayValue(details.pvpGameMode)}`);
      missionLines.push(`**Result:** ${displayValue(details.result)}`);
      missionLines.push(`**${pointsLabel}:** ${formatPoints(report.points_per_participant)}`);
    } else {
      missionLines.push(`**${pointsLabel}:** ${formatPoints(report.points_per_participant)}`);
    }
  } else if (modeKey === 'operations') {
    const base = OPERATIONS_DIFFICULTY_POINTS[details.difficulty || report.difficulty] || 0;
    const geneSeedBonus = details.geneSeed === 'Yes' ? 1 : 0;
    const armouryBonus = Number(details.armouryData || 0) * 0.5;
    missionLines.push(`**Operation:** ${displayValue(details.operation || report.operation_name)}`);
    missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
    missionLines.push(`**Base Points:** ${formatPoints(base)}`);
    missionLines.push(`**Gene Seed Bonus:** +${formatPoints(geneSeedBonus)}`);
    missionLines.push(`**Armoury Data Bonus:** +${formatPoints(armouryBonus)}`);
    missionLines.push(`**Points Before Brotherhood Bonus:** ${formatPoints((base + geneSeedBonus + armouryBonus) * multiplier)}`);
    addCommonTotal();
  } else if (modeKey === 'stratagems') {
    const base = STRATAGEMS_DIFFICULTY_POINTS[details.difficulty || report.difficulty] || 0;
    const geneSeedBonus = details.geneSeed === 'Yes' ? 1 : 0;
    const armouryBonus = Number(details.armouryData || 0) * 0.5;
    missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
    missionLines.push(`**Base Points:** ${formatPoints(base)}`);
    missionLines.push(`**Gene Seed Bonus:** +${formatPoints(geneSeedBonus)}`);
    missionLines.push(`**Armoury Data Bonus:** +${formatPoints(armouryBonus)}`);
    missionLines.push(`**Points Before Brotherhood Bonus:** ${formatPoints((base + geneSeedBonus + armouryBonus) * multiplier)}`);
    addCommonTotal();
  } else if (modeKey === 'siege') {
    const waves = Number(details.wavesCompleted ?? details.waves);
    const countedWaves = Number.isFinite(waves) ? Math.floor(waves / 5) * 5 : 0;
    const base = (Math.floor(countedWaves / 5) * (SIEGE_DIFFICULTY_POINTS[details.difficulty || report.difficulty] || 0));
    missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
    missionLines.push(`**Waves Completed:** ${displayValue(details.wavesCompleted ?? details.waves)}`);
    missionLines.push(`**Waves Counted for Scoring:** ${countedWaves}`);
    missionLines.push(`**Base Points:** ${formatPoints(base)}`);
    missionLines.push(`**Adjusted Base Points:** ${formatPoints(base * multiplier)}`);
    addCommonTotal();
  } else if (modeKey === 'pvp') {
    const base = PVP_RESULT_POINTS[details.result] || 0;
    missionLines.push(`**PVP Game Mode:** ${displayValue(details.pvpGameMode)}`);
    missionLines.push(`**Result:** ${displayValue(details.result)}`);
    missionLines.push(`**Base Points:** ${formatPoints(base)}`);
    missionLines.push(`**Points After Double AAR:** ${formatPoints(base * multiplier)}`);
    addCommonTotal();
  } else {
    missionLines.push(`**${pointsLabel}:** ${formatPoints(report.points_per_participant)}`);
  }

  return createCard(
    'AFTER ACTION REPORT',
    status,
    [
      `**Report:** ${modeLabel} #${report.id}\n**Submitted:** ${formatTimestamp(report.created_at)}`,
      `**Submitted by**\n<@${report.submitter_id}>`,
      `### Mission Details\n${missionLines.join('\n')}`,
      `### Brotherhood Roster (${participantIds.length}/3)\n${participantIds.map(id => `<@${id}>`).join('\n')}`
    ],
    evidence,
    'Mission Evidence',
    reviewResult
  );
}

function buildTrialReviewCard({
  submission,
  completerIds,
  participantIds,
  brotherhoodMemberIds,
  evidence,
  status = 'pending',
  reviewResult = null,
  completerProgress = {},
  keshigProgress = {}
}) {
  const details = parseJson(submission.details_json);
  const trialSystem = submission.trial_system;
  const trialKey = String(submission.trial_key || 'trial').toLowerCase();
  const trialName = trialKey === 'golden_keshig'
    ? 'Keshig'
    : trialKey.split('_').map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ');
  const advancedTrialTitles = {
    veteran: 'VETERAN TRIAL',
    bladeguard_chaos: 'BLADEGUARD VETERAN TRIALS',
    bladeguard_tyranids: 'BLADEGUARD VETERAN TRIALS',
    sternguard_chaos: 'STERNGUARD VETERAN TRIALS',
    sternguard_tyranids: 'STERNGUARD VETERAN TRIALS'
  };
  const officerTrialTitles = {
    sergeant: 'SERGEANT TRIAL',
    veteran_sergeant: 'VETERAN SERGEANT TRIAL',
    lieutenant: 'LIEUTENANT TRIAL',
    khan: 'KHAN TRIAL',
    khan_inferno: 'KHAN TRIAL',
    khan_decapitation: 'KHAN TRIAL',
    khan_fall_of_atreus: 'KHAN TRIAL',
    khan_vortex: 'KHAN TRIAL'
  };
  const systemTitle = trialSystem === 'keshig'
    ? (trialKey === 'ebon_keshig' ? 'ZARTS // EBON KESHIG TRIAL' : 'ZARTS // KESHIG TRIAL')
    : trialSystem === 'neophyte'
    ? 'NEOPHYTE TRIAL'
    : trialSystem === 'officer'
      ? (officerTrialTitles[trialKey] || `${trialName.toUpperCase()} TRIAL`)
      : (advancedTrialTitles[trialKey] || `${trialName.toUpperCase()} TRIAL`);

  const detailLines = Object.entries(details).map(([key, value]) => {
    const label = key.replace(/[A-Z]/g, letter => ` ${letter}`).replace(/^./, letter => letter.toUpperCase());
    return `**${label}:** ${displayValue(value)}`;
  });
  if (trialSystem !== 'neophyte' && trialSystem !== 'keshig') {
    detailLines.push(`**AAR Points on Approval (Trial Applicant):** ${formatPoints(submission.points_per_applicant)}`);
  } else if (trialSystem === 'neophyte') {
    detailLines.push('**Neophyte Trial Points:** 0');
    detailLines.push('**Brotherhood Member Reward:** +2 Saga Points if the member no longer holds the Neophyte role when approved.');
  }

  const completerLines = completerIds.map(id => {
    const progress = completerProgress[id];
    const progressText = progress === undefined ? '' : ` • Progression: ${progress}/3`;
    return `• <@${id}>${progressText}`;
  });

  const brotherhoodLines = brotherhoodMemberIds.map(id =>
    trialSystem === 'neophyte'
      ? `• <@${id}> • +2 Saga Points projected (role checked again at approval)`
      : `• <@${id}>`
  );

  const completerHeading = trialSystem === 'advanced'
    ? '### Trial Completers'
    : `### Trial Completers (${completerIds.length})`;
  const brotherhoodHeading = trialSystem === 'advanced'
    ? '### Brotherhood Members'
    : `### Brotherhood Members (${brotherhoodMemberIds.length})`;
  const sections = [
    `**Submission:** ${trialSystem === 'keshig' ? 'Keshig Trial' : 'Trial'} #${submission.id}\n**Submitted by:** <@${submission.submitter_id}>\n**Trial Selection:** ${trialName}`,
    `${completerHeading}\n${completerLines.join('\n') || 'None'}`,
    `${brotherhoodHeading}\n${brotherhoodLines.join('\n') || 'None'}`,
    `### Trial Details\n${detailLines.join('\n')}`
  ];


  if (trialSystem === 'keshig' && status === 'approved') {
    const progressionLines = completerIds.map(id => {
      const progress = keshigProgress[id];
      if (trialKey === 'ebon_keshig') {
        return `<@${id}>: **${Number(progress?.victories || 0)}/5 victories**`;
      }
      const completedMaps = progress?.completedMaps || [];
      const mapLines = completedMaps.length
        ? completedMaps.map(mapName => `  ${mapName}: 1/1`).join('\n')
        : '  No maps completed yet';
      return `<@${id}>\n${mapLines}`;
    });
    sections.push(`### Keshig Progression\n${progressionLines.join('\n\n')}`);
  }

  return createCard(systemTitle, status, sections, evidence, 'Trial Evidence', reviewResult);
}

function buildHuntReviewCard({
  submission,
  challenge,
  participantIds,
  completerIds,
  evidence,
  status = 'pending',
  reviewResult = null
}) {
  const details = parseJson(submission.details_json);
  const challengeName = challenge?.name || String(submission.challenge_key || 'Hunt')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase());
  const challengeRequirements = challenge?.requirements || [];
  const detailLines = [
    `**Challenge:** ${challengeName}`,
    `**AAR Points:** ${formatPoints(submission.points_per_participant)} per participant`,

    ...Object.entries(details).map(([key, value]) => {
      const label = key.replace(/[A-Z]/g, letter => ` ${letter}`).replace(/^./, letter => letter.toUpperCase());
      return `**${label}:** ${displayValue(value)}`;
    }),
    ...(challengeRequirements.length ? [`**Requirements:**\n${challengeRequirements.join('\n')}`] : [])
  ];
  if (submission.safety_flag) {
    detailLines.push(`**Safety Flag — Manual Review Required:** ${submission.safety_flag}`);
  }

  return createCard(
    'HUNT COMPLETION',
    status,
    [
      `**Submission:** Hunt #${submission.id}\n**Submitted by:** <@${submission.submitter_id}>`,
      `### Challenge Details\n${detailLines.join('\n')}`,
      `### Challenge Completers (${completerIds.length})\n${completerIds.map(id => `<@${id}>`).join('\n') || 'None'}`,
      `### Participants (${participantIds.length})\n${participantIds.map(id => `<@${id}>`).join('\n') || 'None'}`,
      `**Reward Role:** ${submission.reward_role_id ? `<@&${submission.reward_role_id}>` : 'None configured'}`
    ],
    evidence,
    'Challenge Evidence',
    reviewResult
  );
}

module.exports = {
  formatPoints,
  parseJson,
  buildAarReviewCard,
  buildTrialReviewCard,
  buildHuntReviewCard
};
