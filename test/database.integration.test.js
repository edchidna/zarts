'use strict';

const test = require('node:test');
const { Events } = require('discord.js');
const assert = require('node:assert/strict');
const database = require('../src/database/client');
const { runMigrations } = require('../src/database/migrations');
const {
  ensureMember,
  deleteMemberData
} = require('../src/database/repositories/members');
const {
  createAarReport,
  reviewAarReport
} = require('../src/database/repositories/aar');
const { getMemberAarPoints, adjustAarPoints } = require('../src/database/repositories/points');
const doubleAar = require('../src/database/repositories/double-aar');
const honors = require('../src/database/repositories/honors');
const promotions = require('../src/database/repositories/promotions');
const audit = require('../src/database/repositories/audit');
const hunts = require('../src/database/repositories/hunts');
const { getMemberResourceTotals } = require('../src/database/repositories/profile');
const rankProgression = require('../src/database/repositories/rank-progression');
const trials = require('../src/database/repositories/trials');
const trialEligibility = require('../src/features/trials/eligibility');
const auditRepository = require('../src/database/repositories/audit');
const promotionRepository = require('../src/database/repositories/promotions');
const { syncPendingRankRoles } = require('../src/features/ranks/role-sync');
const {
  getAuxiliaryBrotherhoodRemovalRoleId,
  getAuxiliaryPromotionRemovalRoleId,
  getSergeantPromotionRoleChanges
} = require('../src/features/promotions/discord');
const { getSelectedUserList } = require('../src/features/trials/discord');
const { ensureMemberFromDiscord } = require('../src/features/ranks/bootstrap');
const {
  syncPendingRoleActions
} = require('../src/features/ranks/role-actions');
const { queueRoleAction } = require('../src/database/repositories/role-actions');
const { runPendingAarEscalation } = require('../src/jobs/pending-aar-escalation');
const { getDueHuntEscalations, markHuntEscalationSent } = require('../src/database/repositories/scheduler');
const { registerMemberLifecycle } = require('../src/discord/events/member-lifecycle');

test('local libSQL migrations, AAR approval and member departure cleanup', async () => {
  try {
    assert.deepEqual(
      getSelectedUserList({ getSelectedUsers: () => null }, 'trial_squad'),
      []
    );
    assert.deepEqual(
      getSelectedUserList({
        getSelectedUsers: () => new Map([['member-1', { id: 'member-1' }]])
      }, 'trial_squad'),
      [{ id: 'member-1' }]
    );
    await database.initializeDatabase({ url: 'file::memory:' });
    const applied = await runMigrations();
    assert.deepEqual(applied, ['001', '002', '003', '004', '005', '006', '007', '008', '009', '010', '011', '012', '014', '015', '016', '017', '018', '019', '020', '021', '022', '023', '024', '025', '026', '027', '028', '029', '030', '031', '032', '033', '034']);

    const escalationChannels = [];
    const escalationResult = await runPendingAarEscalation({
      channels: {
        fetch: async channelId => {
          escalationChannels.push(channelId);
          return {
            isTextBased: () => true,
            isSendable: () => true,
            messages: { fetch: async () => [] },
            send: async () => ({ id: 'unexpected-message' })
          };
        }
      }
    }, {
      channels: { aarReview: 'aar-review-channel', ncoReview: 'nco-review-channel', reportOverview: null },
      roles: { administrator: 'admin-role', greatKhan: 'khan-role', nco: 'nco-role', auxiliaryOfficer: 'aux-role', highOfficer: 'high-role' },
      discord: { guildId: 'guild-1' }
    });
    assert.deepEqual(escalationChannels, ['nco-review-channel']);
    assert.deepEqual(escalationResult, { checked: 0, notified: 0 });

    const existingProgression = {
      mainRankKey: 'battle_brother',
      officerRankKey: 'lieutenant',
      auxiliaryDepartmentKey: 'techmarines',
      auxiliaryRankKey: 'forge_lord'
    };
    await ensureMember(
      'bootstrap-test',
      'guild-1',
      '2026-01-01T00:00:00.000Z',
      existingProgression
    );
    await ensureMember(
      'bootstrap-test',
      'guild-1',
      '2026-01-01T00:00:00.000Z',
      { mainRankKey: 'neophyte' }
    );
    const bootstrappedMember = await database.execute({
      sql: `SELECT main_rank_key, officer_rank_key, auxiliary_department_key, auxiliary_rank_key
            FROM members WHERE user_id = 'bootstrap-test'`
    });
    assert.deepEqual(bootstrappedMember.rows[0], {
      main_rank_key: 'battle_brother',
      officer_rank_key: 'lieutenant',
      auxiliary_department_key: 'techmarines',
      auxiliary_rank_key: 'forge_lord'
    });

    await ensureMember(
      'bootstrap-rejoin-test',
      'guild-1',
      '2026-01-01T00:00:00.000Z',
      existingProgression
    );
    await ensureMember(
      'bootstrap-rejoin-test',
      'guild-1',
      '2026-02-01T00:00:00.000Z',
      existingProgression
    );
    const resetProgression = await database.execute({
      sql: `SELECT main_rank_key, officer_rank_key, auxiliary_department_key, auxiliary_rank_key
            FROM members WHERE user_id = 'bootstrap-rejoin-test'`
    });
    assert.deepEqual(resetProgression.rows[0], {
      main_rank_key: 'unassigned',
      officer_rank_key: null,
      auxiliary_department_key: null,
      auxiliary_rank_key: null
    });

    const bootstrapConfig = {
      rankRoles: {
        neophyte: 'role-neophyte',
        battleBrother: 'role-battle-brother',
        officerLieutenant: 'role-lieutenant'
      },
      auxiliaryAffiliationRoles: {
        techmarines: 'role-forge-affiliation'
      },
      auxiliaryRoles: {
        techmarines: { forgeLord: 'role-forge-lord' }
      }
    };
    const discordRoleMember = {
      id: 'discord-role-bootstrap',
      guild: { id: 'guild-1' },
      joinedAt: new Date('2026-01-01T00:00:00.000Z'),
      roles: {
        cache: new Set([
          'role-battle-brother',
          'role-lieutenant',
          'role-forge-affiliation',
          'role-forge-lord'
        ])
      }
    };
    await ensureMemberFromDiscord(discordRoleMember, bootstrapConfig);
    const importedDiscordRanks = await database.execute({
      sql: `SELECT main_rank_key, officer_rank_key, auxiliary_department_key, auxiliary_rank_key
            FROM members WHERE user_id = 'discord-role-bootstrap'`
    });
    assert.deepEqual(importedDiscordRanks.rows[0], {
      main_rank_key: 'battle_brother',
      officer_rank_key: 'lieutenant',
      auxiliary_department_key: 'techmarines',
      auxiliary_rank_key: 'forge_lord'
    });

    await ensureMemberFromDiscord({
      ...discordRoleMember,
      roles: { cache: new Set(['role-neophyte']) }
    }, bootstrapConfig);
    const preservedDiscordRanks = await database.execute({
      sql: `SELECT main_rank_key, officer_rank_key, auxiliary_department_key, auxiliary_rank_key
            FROM members WHERE user_id = 'discord-role-bootstrap'`
    });
    assert.deepEqual(preservedDiscordRanks.rows[0], importedDiscordRanks.rows[0]);

    await ensureMember('secondary-server-user', 'guild-1', '2026-01-01T00:00:00.000Z');
    const memberLifecycleHandlers = new Map();
    const memberLifecycleClient = {
      on(event, callback) { memberLifecycleHandlers.set(event, callback); },
      once(event, callback) { memberLifecycleHandlers.set(event, callback); }
    };
    registerMemberLifecycle(memberLifecycleClient, {
      discord: { guildId: 'guild-1' },
      rankRoles: { neophyte: null }
    });
    await memberLifecycleHandlers.get(Events.GuildMemberRemove)({
      id: 'secondary-server-user',
      guild: { id: 'other-guild' }
    });
    let secondaryMemberRecord = await database.execute({
      sql: "SELECT user_id FROM members WHERE user_id = 'secondary-server-user'"
    });
    assert.equal(secondaryMemberRecord.rows.length, 1);
    await memberLifecycleHandlers.get(Events.GuildMemberRemove)({
      id: 'secondary-server-user',
      guild: { id: 'guild-1' }
    });
    secondaryMemberRecord = await database.execute({
      sql: "SELECT user_id FROM members WHERE user_id = 'secondary-server-user'"
    });
    assert.equal(secondaryMemberRecord.rows.length, 0);

    await ensureMember('race-departure-user', 'guild-1', '2026-01-01T00:00:00.000Z');
    let releaseMemberFetch;
    const memberFetchGate = new Promise(resolve => { releaseMemberFetch = resolve; });
    const raceGuild = {
      id: 'guild-1',
      shardId: 0,
      memberCount: 10,
      members: { fetch: async () => memberFetchGate }
    };
    const raceHandlers = new Map();
    const raceClient = {
      guilds: {
        cache: new Map([['guild-1', raceGuild]]),
        fetch: async () => raceGuild
      },
      on(event, callback) { raceHandlers.set(event, callback); },
      once(event, callback) { raceHandlers.set(event, callback); }
    };
    registerMemberLifecycle(raceClient, {
      discord: { guildId: 'guild-1' },
      rankRoles: { neophyte: null }
    });
    const startupReconciliation = raceHandlers.get(Events.ClientReady)(raceClient);
    let departureFinished = false;
    const queuedDeparture = raceHandlers.get(Events.GuildMemberRemove)({
      id: 'race-departure-user',
      guild: { id: 'guild-1' }
    }).then(() => { departureFinished = true; });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(departureFinished, false);
    releaseMemberFetch(new Map([['bot-user', { user: { bot: true } }]]));
    await startupReconciliation;
    await queuedDeparture;
    const raceMemberRecord = await database.execute({
      sql: "SELECT user_id FROM members WHERE user_id = 'race-departure-user'"
    });
    assert.equal(raceMemberRecord.rows.length, 0);

    await ensureMember('submitter', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('participant', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('aar-shared-survivor', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('reviewer', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('hunt-submitter', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('hunt-completer', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('rank-test', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('points-adjustment-test', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('neophyte-test', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('neophyte-shared', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('neophyte-brother', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('submitter-leaves', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('veteran-candidate', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('officer-candidate', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('wrong-sergeant-rank', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('aux-candidate', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('rejoin-test', 'guild-1', '2026-01-01T00:00:00.000Z');
    await database.execute({
      sql: `
        INSERT INTO aar_point_ledger (user_id, source_type, source_id, points)
        VALUES ('rejoin-test', 'manual_adjustment', 'rejoin-old-points', 250)
      `
    });
    await database.execute({
      sql: "UPDATE members SET main_rank_key = 'veteran' WHERE user_id = 'rejoin-test'"
    });
    await ensureMember('rejoin-test', 'guild-1', '2026-02-01T00:00:00.000Z');
    assert.equal(await getMemberAarPoints('rejoin-test'), 0);
    const rejoinedMember = await database.execute({
      sql: "SELECT main_rank_key, joined_at FROM members WHERE user_id = 'rejoin-test'"
    });
    assert.equal(rejoinedMember.rows[0].main_rank_key, 'unassigned');
    assert.equal(rejoinedMember.rows[0].joined_at, '2026-02-01T00:00:00.000Z');

    await ensureMember('atomic-rejoin-test', 'guild-1', '2026-01-01T00:00:00.000Z', {
      mainRankKey: 'veteran',
      officerRankKey: 'lieutenant'
    });
    await database.execute({
      sql: `INSERT INTO aar_point_ledger
        (user_id, source_type, source_id, points)
        VALUES ('atomic-rejoin-test', 'manual_adjustment', 'atomic-rejoin-points', 75)`
    });
    await database.execute(`
      CREATE TRIGGER fail_atomic_rejoin_insert
      BEFORE INSERT ON members
      WHEN NEW.user_id = 'atomic-rejoin-test'
      BEGIN
        SELECT RAISE(ABORT, 'simulated rejoin insert failure');
      END
    `);
    await assert.rejects(
      () => ensureMember('atomic-rejoin-test', 'guild-1', '2026-02-01T00:00:00.000Z'),
      /simulated rejoin insert failure/
    );
    await database.execute('DROP TRIGGER fail_atomic_rejoin_insert');
    const atomicRejoinRestored = await database.execute({
      sql: `SELECT joined_at, main_rank_key, officer_rank_key
            FROM members WHERE user_id = 'atomic-rejoin-test'`
    });
    assert.deepEqual(atomicRejoinRestored.rows[0], {
      joined_at: '2026-01-01T00:00:00.000Z',
      main_rank_key: 'veteran',
      officer_rank_key: 'lieutenant'
    });
    assert.equal(await getMemberAarPoints('atomic-rejoin-test'), 75);

    await database.execute({
      sql: "UPDATE members SET main_rank_key = 'scout' WHERE user_id = 'rank-test'"
    });
    await database.execute({
      sql: `
        INSERT INTO aar_point_ledger
          (user_id, source_type, source_id, points, reason)
        VALUES ('rank-test', 'manual_adjustment', 'rank-test-50', 50, 'rank test')
      `
    });
    const rankResult = await rankProgression.evaluateAutomaticPromotion({
      userId: 'rank-test',
      approvedReport: {
        game_mode: 'operations',
        difficulty: 'Lethal',
        reportId: 77,
        reviewerId: 'reviewer',
        rankRoleIds: { battleBrother: 'test-battle-brother-role' }
      }
    });
    assert.equal(rankResult.status, 'no_automatic_promotion');
    const rankAfterAarApproval = await database.execute({
      sql: "SELECT main_rank_key FROM members WHERE user_id = 'rank-test'"
    });
    assert.equal(rankAfterAarApproval.rows[0].main_rank_key, 'scout');
    const unexpectedAutomaticRankGrant = await database.execute({
      sql: "SELECT COUNT(*) AS total FROM rank_role_grants WHERE user_id = 'rank-test'"
    });
    assert.equal(Number(unexpectedAutomaticRankGrant.rows[0].total), 0);

    await ensureMember('discord-rank-promotion-test', 'guild-1', '2026-01-01T00:00:00.000Z');
    await database.execute({
      sql: `INSERT INTO aar_point_ledger
        (user_id, source_type, source_id, points)
        VALUES ('discord-rank-promotion-test', 'manual_adjustment', 'discord-rank-promotion-500', 500)`
    });
    const discordConfirmedPromotion = await rankProgression.evaluateAutomaticPromotion({
      userId: 'discord-rank-promotion-test',
      approvedReport: {
        reportId: 78,
        reviewerId: 'reviewer',
        currentMainRankKey: 'battle_brother',
        rankRoleIds: {
          battleBrother: 'test-battle-brother-role',
          provenWarrior: 'test-proven-warrior-role'
        }
      }
    });
    assert.equal(discordConfirmedPromotion.status, 'promoted');
    assert.equal(discordConfirmedPromotion.previousRankKey, 'battle_brother');
    assert.equal(discordConfirmedPromotion.newRankKey, 'proven_warrior');
    const discordConfirmedRank = await database.execute({
      sql: `SELECT main_rank_key FROM members WHERE user_id = 'discord-rank-promotion-test'`
    });
    assert.equal(discordConfirmedRank.rows[0].main_rank_key, 'proven_warrior');
    const provenWarriorGrant = await database.execute({
      sql: `SELECT previous_role_id, remove_role_id FROM rank_role_grants
            WHERE user_id = 'discord-rank-promotion-test' AND rank_key = 'proven_warrior'`
    });
    assert.equal(provenWarriorGrant.rows[0].previous_role_id, null);
    assert.equal(provenWarriorGrant.rows[0].remove_role_id, null);

    const auxiliaryBrotherhoodConfig = {
      rankRoles: { battleBrother: 'battle-brother-role' },
      brotherhoodRoles: { firefist: 'firefist-role', eagle: 'eagle-role' }
    };
    const eagleMember = { roles: { cache: { has: roleId => roleId === 'eagle-role' || roleId === 'battle-brother-role' } } };
    const firefistMember = { roles: { cache: { has: roleId => roleId === 'firefist-role' || roleId === 'battle-brother-role' } } };
    for (const [departmentKey, ranks] of Object.entries(require('../src/features/ranks/ranks').AUXILIARY_DEPARTMENTS)) {
      assert.equal(
        getAuxiliaryPromotionRemovalRoleId(eagleMember, auxiliaryBrotherhoodConfig, departmentKey, ranks.at(-1).key, 'none'),
        'battle-brother-role'
      );
      assert.equal(
        getAuxiliaryPromotionRemovalRoleId(eagleMember, auxiliaryBrotherhoodConfig, departmentKey, ranks[2].key, ranks.at(-1).key),
        null
      );
      assert.equal(
        getAuxiliaryPromotionRemovalRoleId(eagleMember, auxiliaryBrotherhoodConfig, departmentKey, ranks[0].key, ranks[1].key),
        'eagle-role'
      );
    }
    for (const [departmentKey, ranks] of Object.entries(require('../src/features/ranks/ranks').AUXILIARY_DEPARTMENTS)) {
      assert.equal(
        getAuxiliaryBrotherhoodRemovalRoleId(eagleMember, auxiliaryBrotherhoodConfig, departmentKey, ranks[0].key),
        'eagle-role'
      );
      assert.equal(
        getAuxiliaryBrotherhoodRemovalRoleId(eagleMember, auxiliaryBrotherhoodConfig, departmentKey, ranks[1].key),
        'eagle-role'
      );
      assert.equal(
        getAuxiliaryBrotherhoodRemovalRoleId(eagleMember, auxiliaryBrotherhoodConfig, departmentKey, ranks[2].key),
        null
      );
      assert.equal(
        getAuxiliaryBrotherhoodRemovalRoleId(firefistMember, auxiliaryBrotherhoodConfig, departmentKey, ranks[0].key),
        'firefist-role'
      );
    }

    const addedPoints = await adjustAarPoints({
      userId: 'points-adjustment-test',
      points: 2.5,
      reason: 'Verified manual addition',
      actorUserId: 'reviewer'
    });
    assert.equal(addedPoints.total, 2.5);

    const deductedPoints = await adjustAarPoints({
      userId: 'points-adjustment-test',
      points: -1.5,
      reason: 'Verified manual deduction',
      actorUserId: 'reviewer'
    });
    assert.equal(deductedPoints.total, 1);
    assert.equal(await getMemberAarPoints('points-adjustment-test'), 1);

    await ensureMember('battle-brother-candidate', 'guild-1', '2026-01-01T00:00:00.000Z');
    await database.execute({
      sql: "UPDATE members SET main_rank_key = 'scout' WHERE user_id = ?",
      args: ['battle-brother-candidate']
    });
    await adjustAarPoints({
      userId: 'battle-brother-candidate',
      points: 50,
      reason: 'Battle-Brother eligibility test points',
      actorUserId: 'reviewer'
    });

    const substantialReportId = await createAarReport({
      submitterId: 'battle-brother-candidate',
      guildId: 'guild-1',
      gameMode: 'operations',
      operationName: 'Inferno',
      difficulty: 'Substantial',
      pointsPerParticipant: 0.5,
      participantIds: [],
      evidence: [{ fileName: 'substantial.png', fileUrl: 'https://example.invalid/substantial.png' }]
    });
    assert.equal((await reviewAarReport({
      reportId: substantialReportId,
      reviewerId: 'reviewer',
      decision: 'approved'
    })).status, 'approved');
    assert.equal(
      (await trialEligibility.checkPromotionEligibility('battle-brother-candidate', 'battle_brother')).eligible,
      false
    );

    const rejectedLethalReportId = await createAarReport({
      submitterId: 'battle-brother-candidate',
      guildId: 'guild-1',
      gameMode: 'operations',
      operationName: 'Inferno',
      difficulty: 'Absolute',
      pointsPerParticipant: 0.5,
      participantIds: [],
      evidence: [{ fileName: 'rejected-absolute.png', fileUrl: 'https://example.invalid/rejected-absolute.png' }]
    });
    assert.equal((await reviewAarReport({
      reportId: rejectedLethalReportId,
      reviewerId: 'reviewer',
      decision: 'rejected'
    })).status, 'rejected');
    assert.equal(await getMemberAarPoints('battle-brother-candidate'), 50.5);
    assert.equal(
      (await trialEligibility.checkPromotionEligibility('battle-brother-candidate', 'battle_brother')).eligible,
      false
    );

    const lethalReportId = await createAarReport({
      submitterId: 'battle-brother-candidate',
      guildId: 'guild-1',
      gameMode: 'operations',
      operationName: 'Inferno',
      difficulty: 'Lethal',
      pointsPerParticipant: 0.5,
      participantIds: [],
      evidence: [{ fileName: 'lethal.png', fileUrl: 'https://example.invalid/lethal.png' }]
    });
    const lethalApproval = await reviewAarReport({
      reportId: lethalReportId,
      reviewerId: 'reviewer',
      decision: 'approved',
      currentMainRankKeys: { 'battle-brother-candidate': 'scout' }
    });
    assert.equal(lethalApproval.status, 'approved');
    assert.equal(lethalApproval.eligiblePromotions.length, 1);
    assert.equal(lethalApproval.eligiblePromotions[0].userId, 'battle-brother-candidate');
    const battleBrotherEligibility = await trialEligibility.checkPromotionEligibility(
      'battle-brother-candidate',
      'battle_brother'
    );
    assert.equal(battleBrotherEligibility.eligible, true);
    assert.equal(battleBrotherEligibility.qualifyingReportId, lethalReportId);
    const noAutomaticBattleBrother = await rankProgression.evaluateAutomaticPromotion({
      userId: 'battle-brother-candidate',
      approvedReport: {
        reportId: lethalReportId,
        reviewerId: 'reviewer',
        game_mode: 'operations',
        difficulty: 'Lethal',
        rankRoleIds: { battleBrother: 'battle-brother-role' }
      }
    });
    assert.equal(noAutomaticBattleBrother.status, 'no_automatic_promotion');
    const candidateRank = await database.execute({
      sql: 'SELECT main_rank_key FROM members WHERE user_id = ?',
      args: ['battle-brother-candidate']
    });
    assert.equal(candidateRank.rows[0].main_rank_key, 'scout');

    // Existing eligibility rows must not suppress announcements for later qualifying reports.
    const legacyEligibilityReportId = await createAarReport({
      submitterId: 'battle-brother-candidate',
      guildId: 'guild-1',
      gameMode: 'operations',
      operationName: 'Inferno',
      difficulty: 'Lethal',
      pointsPerParticipant: 0.5,
      participantIds: [],
      evidence: [{ fileName: 'legacy-eligibility.png', fileUrl: 'https://example.invalid/legacy-eligibility.png' }]
    });
    const legacyEligibilityApproval = await reviewAarReport({
      reportId: legacyEligibilityReportId,
      reviewerId: 'reviewer',
      decision: 'approved',
      currentMainRankKeys: { 'battle-brother-candidate': 'scout' }
    });
    assert.equal(legacyEligibilityApproval.eligiblePromotions.length, 1);
    assert.equal(legacyEligibilityApproval.eligiblePromotions[0].qualifyingReportId, legacyEligibilityReportId);

    const alreadyAnnouncedReportId = await createAarReport({
      submitterId: 'battle-brother-candidate',
      guildId: 'guild-1',
      gameMode: 'operations',
      operationName: 'Inferno',
      difficulty: 'Lethal',
      pointsPerParticipant: 0.5,
      participantIds: [],
      evidence: [{ fileName: 'already-announced.png', fileUrl: 'https://example.invalid/already-announced.png' }]
    });
    const alreadyAnnouncedApproval = await reviewAarReport({
      reportId: alreadyAnnouncedReportId,
      reviewerId: 'reviewer',
      decision: 'approved',
      currentMainRankKeys: { 'battle-brother-candidate': 'scout' }
    });
    assert.equal(alreadyAnnouncedApproval.eligiblePromotions.length, 1);
    assert.equal(alreadyAnnouncedApproval.eligiblePromotions[0].qualifyingReportId, alreadyAnnouncedReportId);

    await ensureMember('battle-brother-threshold-crossing', 'guild-1', '2026-01-01T00:00:00.000Z');
    await database.execute({
      sql: "UPDATE members SET main_rank_key = 'scout' WHERE user_id = ?",
      args: ['battle-brother-threshold-crossing']
    });
    await adjustAarPoints({
      userId: 'battle-brother-threshold-crossing',
      points: 49.5,
      reason: 'Threshold crossing regression test',
      actorUserId: 'reviewer'
    });
    const thresholdReportId = await createAarReport({
      submitterId: 'battle-brother-threshold-crossing',
      guildId: 'guild-1',
      gameMode: 'operations',
      operationName: 'Inferno',
      difficulty: 'Lethal',
      pointsPerParticipant: 0.5,
      participantIds: [],
      evidence: [{ fileName: 'threshold.png', fileUrl: 'https://example.invalid/threshold.png' }]
    });
    const thresholdApproval = await reviewAarReport({
      reportId: thresholdReportId,
      reviewerId: 'reviewer',
      decision: 'approved',
      currentMainRankKeys: { 'battle-brother-threshold-crossing': 'scout' }
    });
    assert.equal(thresholdApproval.eligiblePromotions.length, 0);
    assert.equal(
      (await trialEligibility.checkPromotionEligibility('battle-brother-threshold-crossing', 'battle_brother')).eligible,
      false
    );

    const nextLethalReportId = await createAarReport({
      submitterId: 'battle-brother-threshold-crossing',
      guildId: 'guild-1',
      gameMode: 'operations',
      operationName: 'Inferno',
      difficulty: 'Lethal',
      pointsPerParticipant: 0.5,
      participantIds: [],
      evidence: [{ fileName: 'next-lethal.png', fileUrl: 'https://example.invalid/next-lethal.png' }]
    });
    const nextLethalApproval = await reviewAarReport({
      reportId: nextLethalReportId,
      reviewerId: 'reviewer',
      decision: 'approved',
      currentMainRankKeys: { 'battle-brother-threshold-crossing': 'scout' }
    });
    assert.equal(nextLethalApproval.eligiblePromotions.length, 1);
    assert.equal(nextLethalApproval.eligiblePromotions[0].qualifyingReportId, nextLethalReportId);


    const reportId = await createAarReport({
      submitterId: 'submitter',
      guildId: 'guild-1',
      gameMode: 'Operations',
      operationName: 'Test Operation',
      difficulty: 'Average',
      pointsPerParticipant: 5,
      participantIds: ['participant', 'aar-shared-survivor'],
      details: { participantIds: ['submitter', 'participant', 'aar-shared-survivor'], geneSeed: 'Yes', armouryData: 1 },
      evidence: [{
        fileName: 'proof.png',
        fileUrl: 'https://example.invalid/proof.png',
        contentType: 'image/png',
        fileSize: 100
      }]
    });

    const selfReview = await reviewAarReport({
      reportId,
      reviewerId: 'participant',
      decision: 'approved'
    });
    assert.equal(selfReview.status, 'self_review');

    const approved = await reviewAarReport({
      reportId,
      reviewerId: 'reviewer',
      decision: 'approved'
    });
    assert.equal(approved.status, 'approved');
    assert.deepEqual(
      approved.pointChanges
        .map(change => ({
          userId: change.userId,
          previousTotal: change.previousTotal,
          awardedPoints: change.awardedPoints,
          newTotal: change.newTotal
        }))
        .sort((a, b) => a.userId.localeCompare(b.userId)),
      [
        { userId: 'aar-shared-survivor', previousTotal: 0, awardedPoints: 5, newTotal: 5 },
        { userId: 'participant', previousTotal: 0, awardedPoints: 5, newTotal: 5 },
        { userId: 'submitter', previousTotal: 0, awardedPoints: 5, newTotal: 5 }
      ]
    );
    assert.equal(await getMemberAarPoints('submitter'), 5);
    assert.equal(await getMemberAarPoints('participant'), 5);
    assert.deepEqual(await getMemberResourceTotals('participant'), { geneSeed: 1, armouryData: 1 });
    assert.deepEqual(await getMemberResourceTotals('aar-shared-survivor'), { geneSeed: 1, armouryData: 1 });

    await assert.rejects(
      createAarReport({
        submitterId: 'submitter',
        guildId: 'guild-1',
        gameMode: 'Operations',
        pointsPerParticipant: 5,
        participantIds: [],
        evidence: []
      }),
      /between one and six evidence files/
    );

    const hunt = await hunts.createHuntSubmission({
      challengeKey: 'white_scars_test_challenge',
      submitterId: 'hunt-submitter',
      reviewChannelId: 'hunt-review-channel',
      completerIds: ['hunt-completer'],
      participantIds: ['hunt-completer'],
      details: { geneSeed: 'Yes', armouryData: 2, testField: 'complete' },
      pointsPerParticipant: 7,
      doubleAarApplied: true,
      rewardRoleId: 'test-reward-role',
      evidence: [{
        fileName: 'hunt-proof.png',
        fileUrl: 'https://example.invalid/hunt-proof.png',
        contentType: 'image/png',
        fileSize: 100
      }]
    });
    assert.equal(hunt.status, 'pending');
    await database.execute({
      sql: "UPDATE hunt_submissions SET submitted_at = datetime('now', '-2 hours') WHERE id = ?",
      args: [hunt.submissionId]
    });
    const dueHunts = await getDueHuntEscalations();
    assert.equal(dueHunts.some(item => Number(item.submission_id) === hunt.submissionId), true);
    await markHuntEscalationSent(hunt.submissionId, 'hunt-escalation-message');
    const sentHunts = await getDueHuntEscalations();
    assert.equal(sentHunts.some(item => Number(item.submission_id) === hunt.submissionId), false);
    assert.equal((await hunts.reviewHuntSubmission({
      submissionId: hunt.submissionId,
      reviewerId: 'hunt-completer',
      decision: 'approved'
    })).status, 'self_review');
    const huntApproved = await hunts.reviewHuntSubmission({
      submissionId: hunt.submissionId,
      reviewerId: 'reviewer',
      decision: 'approved'
    });
    assert.equal(huntApproved.status, 'approved');
    const firstHuntPointChange = huntApproved.participants.find(item => item.userId === 'hunt-completer');
    assert.deepEqual(firstHuntPointChange.pointChange, {
      previousTotal: 0,
      awardedPoints: 7,
      newTotal: 7
    });
    assert.equal(await getMemberAarPoints('hunt-completer'), 7);

    const huntGrant = await database.execute({
      sql: 'SELECT grant_status FROM hunt_reward_grants WHERE submission_id = ?',
      args: [hunt.submissionId]
    });
    assert.equal(huntGrant.rows[0].grant_status, 'pending');
    await hunts.updateHuntRewardGrant({
      submissionId: hunt.submissionId,
      userId: 'hunt-completer',
      roleId: 'test-reward-role',
      status: 'granted'
    });
    const rewardGrant = await hunts.getHuntRewardGrant({
      submissionId: hunt.submissionId,
      userId: 'hunt-completer',
      roleId: 'test-reward-role'
    });
    assert.equal(rewardGrant.grant_status, 'granted');
    await hunts.updateHuntRewardGrant({
      submissionId: hunt.submissionId,
      userId: 'hunt-completer',
      roleId: 'test-reward-role',
      status: 'revoked'
    });
    const revokedGrant = await hunts.getHuntRewardGrant({
      submissionId: hunt.submissionId,
      userId: 'hunt-completer',
      roleId: 'test-reward-role'
    });
    assert.equal(revokedGrant.grant_status, 'revoked');
    await hunts.updateHuntRewardGrant({
      submissionId: hunt.submissionId,
      userId: 'hunt-completer',
      roleId: 'test-reward-role',
      status: 'granted'
    });

    const duplicateHunt = await hunts.createHuntSubmission({
      challengeKey: 'white_scars_test_challenge',
      submitterId: 'hunt-submitter',
      reviewChannelId: 'hunt-review-channel',
      completerIds: ['hunt-completer'],
      participantIds: ['hunt-completer'],
      details: { geneSeed: 'Yes', armouryData: 3 },
      pointsPerParticipant: 7,
      rewardRoleId: 'test-reward-role',
      evidence: [{
        fileName: 'hunt-proof-2.png',
        fileUrl: 'https://example.invalid/hunt-proof-2.png',
        fileSize: 100
      }]
    });
    assert.equal(duplicateHunt.status, 'flagged');
    assert.deepEqual(duplicateHunt.duplicateIds, [hunt.submissionId]);
    assert.equal(duplicateHunt.duplicateMatch.sameSquad, true);
    assert.deepEqual(duplicateHunt.safetyMetadata.matchedMemberIds.sort(), ['hunt-completer', 'hunt-submitter']);
    const safetyAlertRecord = await database.execute({
      sql: 'SELECT previous_submission_id, status FROM hunt_safety_alerts WHERE submission_id = ?',
      args: [duplicateHunt.submissionId]
    });
    assert.equal(Number(safetyAlertRecord.rows[0].previous_submission_id), hunt.submissionId);
    assert.equal(safetyAlertRecord.rows[0].status, 'pending');

    await ensureMember('hunt-other-member', 'guild-1', '2026-01-01T00:00:00.000Z');
    const participantOnlyOverlap = await hunts.createHuntSubmission({
      challengeKey: 'white_scars_test_challenge',
      submitterId: 'hunt-other-member',
      reviewChannelId: 'hunt-review-channel',
      completerIds: ['hunt-other-member'],
      participantIds: ['hunt-submitter'],
      details: { testField: 'participant-only overlap' },
      pointsPerParticipant: 7,
      rewardRoleId: 'test-reward-role',
      evidence: [{
        fileName: 'hunt-proof-3.png',
        fileUrl: 'https://example.invalid/hunt-proof-3.png',
        fileSize: 100
      }]
    });
    assert.equal(participantOnlyOverlap.status, 'flagged');
    assert.equal(participantOnlyOverlap.duplicateMatch.sameSquad, false);
    assert.deepEqual(participantOnlyOverlap.safetyMetadata.matchedMemberIds, ['hunt-submitter']);

    const duplicateHuntReview = await hunts.reviewHuntSubmission({
      submissionId: duplicateHunt.submissionId,
      reviewerId: 'reviewer',
      decision: 'approved'
    });
    assert.equal(duplicateHuntReview.status, 'approved');
    assert.deepEqual(
      [...duplicateHuntReview.alreadyAwardedUserIds].sort(),
      ['hunt-completer', 'hunt-submitter'].sort()
    );
    assert.deepEqual(duplicateHuntReview.alreadyRewardedUserIds, ['hunt-completer']);
    const duplicateCompleterChange = duplicateHuntReview.participants.find(item => item.userId === 'hunt-completer');
    assert.deepEqual(duplicateCompleterChange.pointChange, {
      previousTotal: 7,
      awardedPoints: 0,
      newTotal: 7
    });
    assert.equal(await getMemberAarPoints('hunt-completer'), 7);
    const duplicateRewardGrant = await database.execute({
      sql: 'SELECT COUNT(*) AS count FROM hunt_reward_grants WHERE submission_id = ?',
      args: [duplicateHunt.submissionId]
    });
    assert.equal(Number(duplicateRewardGrant.rows[0].count), 0);
    assert.deepEqual(
      await getMemberResourceTotals('hunt-completer'),
      { geneSeed: 1, armouryData: 2 }
    );

    const advancedTrialId = await trials.createTrialSubmission({
      trialSystem: 'advanced',
      trialKey: 'veteran',
      submitterId: 'rank-test',
      completerIds: ['rank-test'],
      participantIds: ['reviewer'],
      pointsPerApplicant: 5,
      details: { wavesCompleted: 20 },
      evidence: [{
        fileName: 'advanced-proof.png',
        fileUrl: 'https://example.invalid/advanced-proof.png',
        fileSize: 100
      }]
    });
    await assert.rejects(
      trials.createTrialSubmission({
        trialSystem: 'advanced',
        trialKey: 'veteran',
        submitterId: 'rank-test',
        completerIds: ['rank-test'],
        participantIds: [],
        pointsPerApplicant: 5,
        details: { wavesCompleted: 20 },
        evidence: [{
          fileName: 'duplicate-advanced-proof.png',
          fileUrl: 'https://example.invalid/duplicate-advanced-proof.png',
          fileSize: 100
        }]
      }),
      /already has a pending submission/
    );
    const advancedTrialReview = await trials.reviewTrialSubmission({
      submissionId: advancedTrialId,
      reviewerId: 'hunt-submitter',
      decision: 'approved'
    });
    assert.equal(advancedTrialReview.status, 'approved');
    assert.deepEqual(advancedTrialReview.pointChange, {
      userId: 'rank-test',
      previousTotal: 50,
      awardedPoints: 5,
      newTotal: 55
    });
    assert.equal(await getMemberAarPoints('rank-test'), 55);
    await assert.rejects(
      trials.createTrialSubmission({
        trialSystem: 'advanced',
        trialKey: 'veteran',
        submitterId: 'rank-test',
        completerIds: ['rank-test'],
        participantIds: [],
        pointsPerApplicant: 5,
        details: { wavesCompleted: 20 },
        evidence: [{
          fileName: 'already-completed-proof.png',
          fileUrl: 'https://example.invalid/already-completed-proof.png',
          fileSize: 100
        }]
      }),
      /already completed this Trial/
    );
    assert.equal(await getMemberAarPoints('reviewer'), 0);

    await database.execute({
      sql: "UPDATE members SET main_rank_key = 'proven_warrior' WHERE user_id = 'veteran-candidate'"
    });
    await database.execute({
      sql: `
        INSERT INTO aar_point_ledger (user_id, source_type, source_id, points)
        VALUES ('veteran-candidate', 'manual_adjustment', 'veteran-500', 500)
      `
    });
    const veteranEligibility = await trialEligibility.checkAdvancedTrialEligibility(
      'veteran-candidate',
      'veteran',
      { provenWarrior: 'role-proven-warrior' },
      ['role-proven-warrior']
    );
    assert.equal(veteranEligibility.eligible, true);
    assert.equal(veteranEligibility.currentPoints, 500);
    assert.equal(veteranEligibility.requiredPoints, 500);
    const staleDatabaseRankEligibility = await trialEligibility.checkAdvancedTrialEligibility(
      'veteran-candidate',
      'veteran',
      { provenWarrior: 'role-proven-warrior' },
      []
    );
    assert.equal(staleDatabaseRankEligibility.eligible, false);
    assert.equal(staleDatabaseRankEligibility.currentRank, 'none');
    const stalePromotionRankEligibility = await trialEligibility.checkPromotionEligibility(
      'veteran-candidate',
      'veteran',
      {
        rankRoles: { provenWarrior: 'role-proven-warrior' },
        memberRoleIds: []
      }
    );
    assert.equal(stalePromotionRankEligibility.eligible, false);
    const veteranPromotionBeforeTrial = await trialEligibility.checkPromotionEligibility(
      'veteran-candidate',
      'veteran'
    );
    assert.equal(veteranPromotionBeforeTrial.eligible, false);
    await database.execute({
      sql: `
        INSERT INTO trial_progress (user_id, trial_system, trial_key, submission_id)
        VALUES ('veteran-candidate', 'advanced', 'veteran', 991)
      `
    });
    assert.equal(
      (await trialEligibility.checkPromotionEligibility('veteran-candidate', 'veteran')).eligible,
      true
    );

    await database.execute({
      sql: "UPDATE members SET main_rank_key = 'battle_brother' WHERE user_id = 'officer-candidate'"
    });
    await database.execute({
      sql: `
        INSERT INTO aar_point_ledger (user_id, source_type, source_id, points)
        VALUES ('officer-candidate', 'manual_adjustment', 'officer-250', 250)
      `
    });
    assert.equal(
      (await trialEligibility.checkOfficerTrialEligibility('officer-candidate', 'sergeant')).eligible,
      true
    );
    const sergeantRoleConfig = {
      battleBrother: 'role-battle-brother',
      provenWarrior: 'role-proven-warrior',
      veteran: 'role-veteran',
      scout: 'role-scout'
    };
    const sergeantVeteranMember = {
      roles: { cache: { has: roleId => ['role-veteran', 'role-battle-brother'].includes(roleId) } }
    };
    assert.deepEqual(
      getSergeantPromotionRoleChanges(sergeantVeteranMember, { rankRoles: sergeantRoleConfig }, 'veteran'),
      { previousRoleId: 'role-veteran', removeRoleId: 'role-battle-brother' }
    );
    const sergeantProvenWarriorMember = {
      roles: { cache: { has: roleId => ['role-proven-warrior', 'role-battle-brother'].includes(roleId) } }
    };
    assert.deepEqual(
      getSergeantPromotionRoleChanges(sergeantProvenWarriorMember, { rankRoles: sergeantRoleConfig }, 'proven_warrior'),
      { previousRoleId: 'role-proven-warrior', removeRoleId: 'role-battle-brother' }
    );
    const sergeantBattleBrotherMember = {
      roles: { cache: { has: roleId => roleId === 'role-battle-brother' } }
    };
    assert.deepEqual(
      getSergeantPromotionRoleChanges(sergeantBattleBrotherMember, { rankRoles: sergeantRoleConfig }, 'battle_brother'),
      { previousRoleId: 'role-battle-brother', removeRoleId: null }
    );
    for (const memberRoleIds of [
      ['role-battle-brother'],
      ['role-proven-warrior'],
      ['role-veteran'],
      ['role-battle-brother', 'role-proven-warrior']
    ]) {
      assert.equal(
        (await trialEligibility.checkOfficerTrialEligibility(
          'officer-candidate', 'sergeant', sergeantRoleConfig, memberRoleIds
        )).eligible,
        true
      );
    }
    assert.equal(
      (await trialEligibility.checkOfficerTrialEligibility(
        'officer-candidate', 'sergeant', sergeantRoleConfig, ['role-scout']
      )).eligible,
      false
    );
    await database.execute({
      sql: `
        INSERT INTO trial_progress (user_id, trial_system, trial_key, submission_id)
        VALUES ('officer-candidate', 'officer', 'sergeant', 992)
      `
    });
    assert.equal(
      (await trialEligibility.checkPromotionEligibility('officer-candidate', 'sergeant')).eligible,
      true
    );
    for (const memberRoleIds of [
      ['role-battle-brother'],
      ['role-proven-warrior'],
      ['role-veteran'],
      ['role-battle-brother', 'role-proven-warrior']
    ]) {
      assert.equal(
        (await trialEligibility.checkPromotionEligibility(
          'officer-candidate',
          'sergeant',
          { rankRoles: sergeantRoleConfig, memberRoleIds }
        )).eligible,
        true
      );
    }

    await database.execute({
      sql: "UPDATE members SET main_rank_key = 'scout' WHERE user_id = 'wrong-sergeant-rank'"
    });
    await database.execute({
      sql: `
        INSERT INTO aar_point_ledger (user_id, source_type, source_id, points)
        VALUES ('wrong-sergeant-rank', 'manual_adjustment', 'wrong-sergeant-250', 250)
      `
    });
    await database.execute({
      sql: `
        INSERT INTO trial_progress (user_id, trial_system, trial_key, submission_id)
        VALUES ('wrong-sergeant-rank', 'officer', 'sergeant', 993)
      `
    });
    assert.equal(
      (await trialEligibility.checkPromotionEligibility('wrong-sergeant-rank', 'sergeant')).eligible,
      false
    );

    assert.equal(
      (await trialEligibility.checkAuxiliaryPromotionEligibility(
        'aux-candidate',
        'techmarines',
        'tech_aspirant'
      )).eligible,
      true
    );
    const auxiliaryPromotion = await promotionRepository.promoteMember({
      userId: 'aux-candidate',
      newRankKey: 'tech_aspirant',
      actorUserId: 'reviewer',
      category: 'auxiliary',
      departmentKey: 'techmarines',
      roleId: 'role-tech-aspirant'
    });
    assert.equal(auxiliaryPromotion.status, 'promoted');
    assert.equal(
      (await trialEligibility.checkAuxiliaryPromotionEligibility(
        'aux-candidate',
        'techmarines',
        'techmarine'
      )).eligible,
      true
    );
    assert.equal(
      (await trialEligibility.checkAuxiliaryPromotionEligibility(
        'aux-candidate',
        'techmarines',
        'master_of_the_forge'
      )).eligible,
      false
    );
    assert.equal(
      (await trialEligibility.checkAuxiliaryPromotionEligibility(
        'aux-candidate',
        'techmarines',
        'techmarine',
        {
          rankRoles: {},
          auxiliaryRoles: { techmarines: { techAspirant: 'role-tech-aspirant' } },
          auxiliaryAffiliationRoles: { techmarines: 'role-forge-affiliation' },
          memberRoleIds: []
        }
      )).eligible,
      false
    );

    await database.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, details_json, created_at)
        VALUES ('test_old_audit', 'old-actor', '{}', datetime('now', '-31 days'))
      `
    });
    await database.execute({
      sql: `
        INSERT INTO audit_log (event_type, actor_user_id, details_json)
        VALUES ('test_recent_audit', 'recent-actor', '{}')
      `
    });
    const cleanupPreview = await auditRepository.previewAuditCleanup(30);
    assert.ok(cleanupPreview >= 1);
    const cleanupResult = await auditRepository.cleanupAuditLog({
      actorUserId: 'admin-test',
      days: 30
    });
    assert.ok(cleanupResult.deletedCount >= 1);
    const oldAudit = await database.execute({
      sql: "SELECT COUNT(*) AS count FROM audit_log WHERE event_type = 'test_old_audit'"
    });
    assert.equal(Number(oldAudit.rows[0].count), 0);
    const cleanupRecord = await database.execute({
      sql: "SELECT COUNT(*) AS count FROM audit_log WHERE event_type = 'audit_cleanup' AND actor_user_id = 'admin-test'"
    });
    assert.equal(Number(cleanupRecord.rows[0].count), 1);

    await auditRepository.recordPermissionDenial({
      user: { id: 'denied-user', tag: 'DeniedUser#0001' },
      commandName: 'honor',
      options: { getSubcommand: () => 'give' },
      guildId: 'guild-1',
      channelId: 'officer-channel'
    }, 'insufficient authority');
    const deniedCommand = await database.execute({
      sql: `SELECT actor_user_id, actor_tag, command_name, denial_reason
            FROM audit_log WHERE actor_user_id = 'denied-user'
            ORDER BY id DESC LIMIT 1`
    });
    assert.equal(deniedCommand.rows[0].actor_user_id, 'denied-user');
    assert.equal(deniedCommand.rows[0].actor_tag, 'DeniedUser#0001');
    assert.equal(deniedCommand.rows[0].command_name, 'honor give');
    assert.equal(deniedCommand.rows[0].denial_reason, 'insufficient authority');

    const roleIds = {
      neophyte: 'role-neophyte',
      scout: 'role-scout',
      whiteScars: 'role-white-scars',
      windspeaker: 'role-windspeaker'
    };
    for (const trialKey of ['trial_1', 'trial_2', 'trial_3']) {
      const trialId = await trials.createTrialSubmission({
        trialSystem: 'neophyte',
        trialKey,
        submitterId: 'submitter',
        completerIds: ['neophyte-test'],
        participantIds: ['neophyte-test', 'neophyte-brother'],
        details: {},
        evidence: [{
          fileName: `${trialKey}.png`,
          fileUrl: `https://example.invalid/${trialKey}.png`,
          fileSize: 100
        }]
      });
      const trialReview = await trials.reviewTrialSubmission({
        submissionId: trialId,
        reviewerId: trialKey === 'trial_1' ? 'submitter' : 'reviewer',
        decision: 'approved',
        deferNeophytePostReview: true
      });
      assert.equal(trialReview.status, 'approved');

      const neophyteFinalization = await trials.finalizeNeophyteTrialApproval({
        submissionId: trialId,
        reviewerId: trialKey === 'trial_1' ? 'submitter' : 'reviewer',
        roleIds,
        approverRankName: 'High Officer',
        brotherhoodMemberRoleStatuses: { 'neophyte-brother': false },
        completerNeophyteRoleStatuses: { 'neophyte-test': true }
      });
      assert.equal(neophyteFinalization.status, 'finalized');
      if (trialKey === 'trial_3') {
        assert.deepEqual(neophyteFinalization.graduatedUserIds, ['neophyte-test']);
      }
    }
    assert.equal(await getMemberAarPoints('neophyte-brother'), 6);
    const graduated = await database.execute({
      sql: "SELECT main_rank_key FROM members WHERE user_id = 'neophyte-test'"
    });
    assert.equal(graduated.rows[0].main_rank_key, 'scout');
    const graduationActions = await database.execute({
      sql: "SELECT COUNT(*) AS count FROM role_reconciliation_actions WHERE user_id = 'neophyte-test'"
    });
    assert.equal(Number(graduationActions.rows[0].count), 4);

    await ensureMember('role-action-order-test', 'guild-1', '2026-01-01T00:00:00.000Z');
    for (const roleId of ['scout-role', 'white-scars-role', 'windspeaker-role']) {
      await queueRoleAction({
        userId: 'role-action-order-test',
        roleId,
        actionType: 'add',
        reason: 'Neophyte graduation'
      });
    }
    await queueRoleAction({
      userId: 'role-action-order-test',
      roleId: 'neophyte-role',
      actionType: 'remove',
      reason: 'Neophyte graduation'
    });
    const memberRoleSet = new Set(['neophyte-role']);
    let failWhiteScarsRole = true;
    const roleSyncMember = {
      id: 'role-action-order-test',
      user: { bot: false },
      roles: {
        cache: memberRoleSet,
        add: async role => {
          if (role.id === 'white-scars-role' && failWhiteScarsRole) {
            throw new Error('simulated role hierarchy failure');
          }
          memberRoleSet.add(role.id);
        },
        remove: async role => { memberRoleSet.delete(role.id); }
      }
    };
    const roleSyncGuild = {
      members: { fetch: async () => roleSyncMember },
      roles: { fetch: async roleId => ({ id: roleId }) }
    };
    const roleSyncClient = { guilds: { fetch: async () => roleSyncGuild } };
    const firstRoleSync = await syncPendingRoleActions(
      roleSyncClient,
      'guild-1',
      'role-action-order-test'
    );
    assert.equal(firstRoleSync.some(item => item.status === 'deferred'), true);
    assert.equal(memberRoleSet.has('neophyte-role'), true);
    assert.equal(memberRoleSet.has('scout-role'), true);
    assert.equal(memberRoleSet.has('white-scars-role'), false);

    failWhiteScarsRole = false;
    const secondRoleSync = await syncPendingRoleActions(
      roleSyncClient,
      'guild-1',
      'role-action-order-test'
    );
    assert.equal(secondRoleSync.every(item => item.status === 'completed'), true);
    assert.equal(memberRoleSet.has('neophyte-role'), false);
    assert.equal(memberRoleSet.has('scout-role'), true);
    assert.equal(memberRoleSet.has('white-scars-role'), true);
    assert.equal(memberRoleSet.has('windspeaker-role'), true);

    const graduationSigner = await database.execute({
      sql: "SELECT approving_officer_rank FROM neophyte_graduations WHERE user_id = 'neophyte-test'"
    });
    assert.equal(graduationSigner.rows[0].approving_officer_rank, 'High Officer');

    const sharedTrialId = await trials.createTrialSubmission({
      trialSystem: 'neophyte',
      trialKey: 'trial_1',
      submitterId: 'submitter-leaves',
      completerIds: ['submitter-leaves', 'neophyte-shared'],
      participantIds: ['submitter-leaves', 'neophyte-shared', 'neophyte-brother'],
      evidence: [{
        fileName: 'shared-trial.png',
        fileUrl: 'https://example.invalid/shared-trial.png',
        fileSize: 100
      }]
    });
    await trials.reviewTrialSubmission({
      submissionId: sharedTrialId,
      reviewerId: 'reviewer',
      decision: 'approved',
      roleIds,
      approverRankName: 'High Officer',
      brotherhoodMemberRoleStatuses: { 'neophyte-brother': false }
    });

    const activeEvent = await doubleAar.startDoubleAarEvent({
      actorUserId: 'reviewer',
      durationHours: 2
    });
    assert.equal(activeEvent.status, 'started');
    assert.equal(
      (await doubleAar.startDoubleAarEvent({
        actorUserId: 'reviewer',
        durationHours: 2
      })).status,
      'already_active'
    );
    assert.equal((await doubleAar.getActiveDoubleAarEvent()).id, activeEvent.event.id);
    assert.equal((await doubleAar.stopDoubleAarEvent('reviewer')).status, 'stopped');
    assert.equal(await doubleAar.getActiveDoubleAarEvent(), null);

    const expiringEvent = await doubleAar.startDoubleAarEvent({
      actorUserId: 'reviewer',
      durationHours: 2
    });
    await database.execute({
      sql: "UPDATE double_aar_events SET expires_at = datetime('now', '-1 hour') WHERE id = ?",
      args: [expiringEvent.event.id]
    });
    assert.equal(await doubleAar.getActiveDoubleAarEvent(), null);
    const expiredEventRow = await database.execute({
      sql: 'SELECT status FROM double_aar_events WHERE id = ?',
      args: [expiringEvent.event.id]
    });
    assert.equal(expiredEventRow.rows[0].status, 'expired');
    assert.equal((await doubleAar.stopDoubleAarEvent('reviewer')).status, 'not_active');

    const honorList = await honors.listHonors();
    assert.equal(honorList.length, 5);
    assert.equal(honorList[0].display_name, "Marksman's Honour");
    assert.equal(honorList[4].display_name, 'Crux Terminatus');
    const firstHonor = await honors.giveHonor({
      honorKey: 'honor_1',
      userId: 'submitter',
      actorUserId: 'reviewer'
    });
    const secondHonor = await honors.giveHonor({
      honorKey: 'honor_1',
      userId: 'submitter',
      actorUserId: 'reviewer'
    });
    assert.equal(firstHonor.status, 'awarded');
    assert.equal(secondHonor.status, 'awarded');
    assert.notEqual(secondHonor.awardId, firstHonor.awardId);
    assert.equal((await honors.revokeHonor({
      awardId: firstHonor.awardId,
      userId: 'submitter',
      actorUserId: 'reviewer'
    })).status, 'revoked');
    const reawardedHonor = await honors.giveHonor({
      honorKey: 'honor_1',
      userId: 'submitter',
      actorUserId: 'reviewer'
    });
    assert.equal(reawardedHonor.status, 'awarded');
    assert.notEqual(reawardedHonor.awardId, firstHonor.awardId);

    const firstHonorTwo = await honors.giveHonor({
      honorKey: 'honor_2',
      userId: 'submitter',
      actorUserId: 'reviewer'
    });
    const duplicateHonorTwo = await honors.giveHonor({
      honorKey: 'honor_2',
      userId: 'submitter',
      actorUserId: 'reviewer'
    });
    assert.equal(firstHonorTwo.status, 'awarded');
    assert.equal(duplicateHonorTwo.status, 'awarded');
    assert.notEqual(duplicateHonorTwo.awardId, firstHonorTwo.awardId);

    const honorCardLayout = await honors.getMemberHonorDisplayLayout('submitter');
    assert.equal(honorCardLayout.layoutMode, 'fixed');
    assert.equal(honorCardLayout.leftColumn[0].display_name, "Marksman's Honour");
    assert.equal(honorCardLayout.leftColumn[0].count, 2);
    assert.equal(honorCardLayout.leftColumn[1].display_name, 'Purity Seal');
    assert.equal(honorCardLayout.leftColumn[1].count, 2);
    assert.equal(await honors.getMemberActiveHonorCount('submitter'), 4);
    assert.equal((await honors.getMemberHonorHistory('submitter')).length, 5);

    const promotion = await promotions.promoteMember({
      userId: 'submitter',
      newRankKey: 'battle_brother',
      actorUserId: 'reviewer',
      actorRankName: 'NCO',
      rankName: 'Battle-Brother',
      roleId: 'battle-brother-role',
      additionalRoleId: 'firefist-brotherhood-role',
      removeRoleId: 'windspeaker-brotherhood-role',
      affiliationKey: 'firefist',
      affiliationName: 'Firefist Brotherhood',
      reason: 'integration test'
    });
    assert.equal(promotion.status, 'promoted');
    assert.ok(promotion.promotionId > 0);
    assert.ok(promotion.decreeId > 0);
    const promotionDecree = await promotions.getPromotionDecree(promotion.decreeId);
    assert.equal(promotionDecree.rank_name, 'Battle-Brother');
    assert.equal(promotionDecree.affiliation_name, 'Firefist Brotherhood');
    assert.equal(promotionDecree.actor_rank_name, 'NCO');
    assert.equal(promotionDecree.status, 'pending_template');
    const promotionGrant = await database.execute({
      sql: "SELECT additional_role_id, remove_role_id FROM rank_role_grants WHERE user_id = 'submitter' AND rank_key = 'battle_brother'",
      args: []
    });
    assert.equal(promotionGrant.rows[0].additional_role_id, 'firefist-brotherhood-role');
    assert.equal(promotionGrant.rows[0].remove_role_id, 'windspeaker-brotherhood-role');

    // Re-promoting to a rank with an old "granted" row must queue a fresh Discord role sync.
    await database.execute({
      sql: `UPDATE rank_role_grants
            SET grant_status = 'granted', last_error = 'stale historical status'
            WHERE user_id = 'submitter' AND rank_key = 'battle_brother'`
    });
    await database.execute({
      sql: "UPDATE members SET main_rank_key = 'scout' WHERE user_id = 'submitter'"
    });
    const repeatedPromotion = await promotions.promoteMember({
      userId: 'submitter',
      newRankKey: 'battle_brother',
      actorUserId: 'reviewer',
      actorRankName: 'NCO',
      rankName: 'Battle-Brother',
      roleId: 'battle-brother-role',
      additionalRoleId: 'firefist-brotherhood-role',
      removeRoleId: 'windspeaker-brotherhood-role',
      affiliationKey: 'firefist',
      affiliationName: 'Firefist Brotherhood',
      reason: 're-promotion regression test'
    });
    assert.equal(repeatedPromotion.status, 'promoted');
    const queuedRepeatGrant = await database.execute({
      sql: `SELECT grant_status, last_error FROM rank_role_grants
            WHERE user_id = 'submitter' AND rank_key = 'battle_brother'`
    });
    assert.deepEqual(queuedRepeatGrant.rows[0], {
      grant_status: 'pending',
      last_error: null
    });

    const assignedRoles = new Set(['windspeaker-brotherhood-role']);
    const discordMember = {
      user: { bot: false },
      roles: {
        cache: {
          has: roleId => assignedRoles.has(String(roleId))
        },
        add: async role => { assignedRoles.add(String(role.id)); },
        remove: async role => { assignedRoles.delete(String(role.id)); }
      }
    };
    const fakeGuild = {
      members: {
        fetch: async () => discordMember
      },
      roles: {
        fetch: async roleId => ({ id: String(roleId) })
      }
    };
    const grantSyncResults = await syncPendingRankRoles({
      guilds: { fetch: async () => fakeGuild }
    }, 'guild-1', 'submitter');
    assert.ok(grantSyncResults.some(result =>
      result.rankKey === 'battle_brother' && result.status === 'granted'
    ));
    assert.equal(assignedRoles.has('battle-brother-role'), true);
    assert.equal(assignedRoles.has('firefist-brotherhood-role'), true);
    assert.equal(assignedRoles.has('windspeaker-brotherhood-role'), false);
    const verifiedGrant = await database.execute({
      sql: `SELECT grant_status, last_error FROM rank_role_grants
            WHERE user_id = 'submitter' AND rank_key = 'battle_brother'`
    });
    assert.deepEqual(verifiedGrant.rows[0], {
      grant_status: 'granted',
      last_error: null
    });

    await database.execute({
      sql: `INSERT INTO audit_log (event_type, created_at)
            VALUES ('old_test_event', datetime('now', '-31 days'))`
    });
    assert.equal(await audit.previewAuditCleanup(30), 1);
    const cleanup = await audit.cleanupAuditLog({
      actorUserId: 'reviewer',
      days: 30
    });
    assert.equal(cleanup.deletedCount, 1);
    const cleanupReceipt = await database.execute({
      sql: `SELECT COUNT(*) AS count FROM audit_log
            WHERE event_type = 'audit_cleanup'`
    });
    assert.equal(Number(cleanupReceipt.rows[0].count), 2);

    // Cleanup receipts are protected from subsequent age-based cleanup.
    await database.execute({
      sql: `UPDATE audit_log SET created_at = datetime('now', '-45 days')
            WHERE event_type = 'audit_cleanup'`
    });
    assert.equal(await audit.previewAuditCleanup(30), 0);
    const secondCleanup = await audit.cleanupAuditLog({
      actorUserId: 'reviewer',
      days: 30
    });
    assert.equal(secondCleanup.deletedCount, 0);
    const protectedReceipts = await database.execute({
      sql: `SELECT COUNT(*) AS count FROM audit_log WHERE event_type = 'audit_cleanup'`
    });
    assert.equal(Number(protectedReceipts.rows[0].count), 3);

    const deleted = await deleteMemberData('participant');
    assert.equal(deleted, true);
    assert.equal(await getMemberAarPoints('participant'), 0);
    assert.deepEqual(await getMemberResourceTotals('participant'), { geneSeed: 0, armouryData: 0 });
    assert.deepEqual(await getMemberResourceTotals('aar-shared-survivor'), { geneSeed: 1, armouryData: 1 });

    const remaining = await database.execute({
      sql: 'SELECT COUNT(*) AS count FROM aar_reports WHERE id = ?',
      args: [reportId]
    });
    assert.equal(Number(remaining.rows[0].count), 1);

    const details = await database.execute({
      sql: 'SELECT details_json FROM aar_reports WHERE id = ?',
      args: [reportId]
    });
    assert.deepEqual(JSON.parse(details.rows[0].details_json), {
      participantIds: ['submitter', 'aar-shared-survivor'],
      geneSeed: 'Yes',
      armouryData: 1
    });

    await deleteMemberData('submitter-leaves');
    const retainedSharedProgress = await database.execute({
      sql: `
        SELECT COUNT(*) AS count FROM trial_progress
        WHERE user_id = 'neophyte-shared' AND trial_system = 'neophyte'
      `
    });
    assert.equal(Number(retainedSharedProgress.rows[0].count), 1);

    await deleteMemberData('hunt-submitter');
    const scrubbedHuntSafetyMetadata = await database.execute({
      sql: 'SELECT metadata_json FROM hunt_safety_alerts WHERE submission_id = ?',
      args: [participantOnlyOverlap.submissionId]
    });
    assert.equal(
      JSON.stringify(JSON.parse(scrubbedHuntSafetyMetadata.rows[0].metadata_json)).includes('hunt-submitter'),
      false
    );
    assert.deepEqual(
      await getMemberResourceTotals('hunt-completer'),
      { geneSeed: 1, armouryData: 2 }
    );
    const retainedHuntReward = await database.execute({
      sql: `
        SELECT COUNT(*) AS count FROM hunt_reward_grants
        WHERE user_id = 'hunt-completer' AND grant_status = 'granted'
      `
    });
    assert.equal(Number(retainedHuntReward.rows[0].count), 1);

    const graduationForeignKeys = await database.execute({
      sql: 'PRAGMA foreign_key_list(neophyte_graduations)'
    });
    assert.equal(
      graduationForeignKeys.rows.some(row => row.from === 'approving_officer_id'),
      false
    );
    const graduationApproverBeforeDeparture = await database.execute({
      sql: "SELECT approving_officer_id FROM neophyte_graduations WHERE user_id = 'neophyte-test'"
    });
    assert.equal(graduationApproverBeforeDeparture.rows[0].approving_officer_id, 'reviewer');

    await deleteMemberData('reviewer');
    const signerAfterDeparture = await promotions.getPromotionDecree(promotion.decreeId);
    assert.equal(signerAfterDeparture.actor_user_id, 'former_member');
    const anonymizedDoubleAar = await database.execute({
      sql: "SELECT started_by, ended_by FROM double_aar_events WHERE id = ?",
      args: [activeEvent.event.id]
    });
    assert.equal(anonymizedDoubleAar.rows[0].started_by, 'former_member');
    assert.equal(anonymizedDoubleAar.rows[0].ended_by, 'former_member');

    const anonymizedGraduation = await database.execute({
      sql: "SELECT approving_officer_id FROM neophyte_graduations WHERE user_id = 'neophyte-test'"
    });
    assert.equal(anonymizedGraduation.rows[0].approving_officer_id, 'former_member');

    const honorActorReferences = await database.execute({
      sql: `
        SELECT
          SUM(CASE WHEN awarded_by = 'reviewer' OR revoked_by = 'reviewer' THEN 1 ELSE 0 END) AS old_refs,
          SUM(CASE WHEN awarded_by = 'former_member' THEN 1 ELSE 0 END) AS awarded_refs,
          SUM(CASE WHEN revoked_by = 'former_member' THEN 1 ELSE 0 END) AS revoked_refs
        FROM honor_awards
        WHERE user_id = 'submitter'
      `
    });
    assert.equal(Number(honorActorReferences.rows[0].old_refs || 0), 0);
    assert.equal(Number(honorActorReferences.rows[0].awarded_refs), 5);
    assert.equal(Number(honorActorReferences.rows[0].revoked_refs), 1);

    await deleteMemberData('submitter');
    assert.deepEqual(
      await getMemberResourceTotals('aar-shared-survivor'),
      { geneSeed: 1, armouryData: 1 }
    );
    assert.equal(await getMemberAarPoints('aar-shared-survivor'), 5);


    const protectedCleanupActors = await database.execute({
      sql: `SELECT COUNT(*) AS count FROM audit_log
            WHERE event_type = 'audit_cleanup' AND actor_user_id = 'former_member'`
    });
    assert.equal(Number(protectedCleanupActors.rows[0].count), 2);

    // A failed final member deletion must roll back every earlier cleanup
    // update, including JSON scrubbing and ledger/audit changes.
    await ensureMember('rollback-user', 'guild-1', '2026-01-01T00:00:00.000Z');
    await database.execute({
      sql: `INSERT INTO aar_reports
        (submitter_id, game_mode, details_json, points_per_participant)
        VALUES ('rollback-user', 'operations', ?, 1)`,
      args: [JSON.stringify({ participantIds: ['rollback-user'] })]
    });
    await database.execute({
      sql: `INSERT INTO aar_point_ledger
        (user_id, source_type, source_id, points)
        VALUES ('rollback-user', 'manual_adjustment', 'rollback-points', 12)`
    });
    await database.execute({
      sql: `INSERT INTO audit_log
        (event_type, actor_user_id, target_user_id, details_json)
        VALUES ('rollback_test', 'rollback-user', 'rollback-user', '{}')`
    });
    await database.execute(`
      CREATE TRIGGER fail_rollback_member_delete
      BEFORE DELETE ON members
      WHEN OLD.user_id = 'rollback-user'
      BEGIN
        SELECT RAISE(ABORT, 'simulated member cleanup failure');
      END
    `);

    await assert.rejects(
      () => deleteMemberData('rollback-user'),
      /simulated member cleanup failure/
    );
    await database.execute('DROP TRIGGER fail_rollback_member_delete');

    const rollbackMember = await database.execute({
      sql: `SELECT user_id FROM members WHERE user_id = 'rollback-user'`
    });
    assert.equal(rollbackMember.rows.length, 1);
    assert.equal(await getMemberAarPoints('rollback-user'), 12);

    const rollbackReport = await database.execute({
      sql: `SELECT details_json FROM aar_reports WHERE submitter_id = 'rollback-user'`
    });
    assert.deepEqual(JSON.parse(rollbackReport.rows[0].details_json), {
      participantIds: ['rollback-user']
    });

    const rollbackAudit = await database.execute({
      sql: `SELECT actor_user_id, target_user_id FROM audit_log
            WHERE event_type = 'rollback_test'`
    });
    assert.equal(rollbackAudit.rows[0].actor_user_id, 'rollback-user');
    assert.equal(rollbackAudit.rows[0].target_user_id, 'rollback-user');
  } finally {
    await database.closeDatabase();
  }
});
