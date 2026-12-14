'use strict';

const {
  ContainerBuilder,
  TextDisplayBuilder,
  SeparatorBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder
} = require('discord.js');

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
  const modeLabels = {
    operations: 'Operations',
    stratagems: 'Stratagems',
    siege: 'Siege',
    pvp: 'PVP'
  };
  const modeLabel = modeLabels[mode.toLowerCase()] || mode;
  const pointsLabel = status === 'approved'
    ? 'AAR Points Awarded Per Participant'
    : status === 'rejected'
      ? 'Submitted AAR Points (Not Awarded) Per Participant'
      : 'Provisional AAR Points Per Participant';

  const missionLines = [];
  if (mode.toLowerCase() === 'operations') {
    missionLines.push(`**Operation:** ${displayValue(details.operation || report.operation_name)}`);
    missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
    missionLines.push(`**Gene Seed:** ${displayValue(details.geneSeed)}`);
    missionLines.push(`**Armoury Data:** ${displayValue(details.armouryData)}`);
  } else if (mode.toLowerCase() === 'stratagems') {
    missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
    missionLines.push(`**Gene Seed:** ${displayValue(details.geneSeed)}`);
    missionLines.push(`**Armoury Data:** ${displayValue(details.armouryData)}`);
  } else if (mode.toLowerCase() === 'siege') {
    const waves = details.wavesCompleted ?? details.waves;
    missionLines.push(`**Difficulty:** ${displayValue(details.difficulty || report.difficulty)}`);
    missionLines.push(`**Waves Completed:** ${displayValue(waves)}`);
    if (Number.isFinite(Number(waves))) {
      missionLines.push(`**Waves Counted for Scoring:** ${Math.floor(Number(waves) / 5) * 5}`);
    }
  } else if (mode.toLowerCase() === 'pvp') {
    missionLines.push(`**PVP Game Mode:** ${displayValue(details.pvpGameMode)}`);
    missionLines.push(`**Result:** ${displayValue(details.result)}`);
  }
  missionLines.push(`**${pointsLabel}:** ${formatPoints(report.points_per_participant)}`);
  if (details.doubleAarApplied) missionLines.push('**Double AAR:** Active at submission');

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
  completerProgress = {}
}) {
  const details = parseJson(submission.details_json);
  const trialSystem = submission.trial_system;
  const systemTitle = trialSystem === 'neophyte'
    ? 'NEOPHYTE TRIAL'
    : trialSystem === 'officer'
      ? 'OFFICER TRIAL'
      : 'ADVANCED TRIAL';
  const trialName = String(submission.trial_key || 'trial')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, letter => letter.toUpperCase());

  const detailLines = Object.entries(details).map(([key, value]) => {
    const label = key.replace(/[A-Z]/g, letter => ` ${letter}`).replace(/^./, letter => letter.toUpperCase());
    return `**${label}:** ${displayValue(value)}`;
  });
  if (trialSystem !== 'neophyte') {
    detailLines.push(`**AAR Points on Approval (Trial Applicant):** ${formatPoints(submission.points_per_applicant)}`);
  } else {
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

  const sections = [
    `**Submission:** Trial #${submission.id}\n**Submitted by:** <@${submission.submitter_id}>\n**Trial Selection:** ${trialName}`,
    `### Trial Completers (${completerIds.length})\n${completerLines.join('\n') || 'None'}`,
    `### Brotherhood Members (${brotherhoodMemberIds.length})\n${brotherhoodLines.join('\n') || 'None'}`,
    `### Trial Details\n${detailLines.join('\n')}`
  ];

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
    `**Double AAR:** ${Number(submission.double_aar_applied) === 1 ? 'Active at submission' : 'Not active'}`,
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
