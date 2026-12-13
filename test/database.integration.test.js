'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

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
const { getMemberAarPoints } = require('../src/database/repositories/points');

test('local libSQL migrations, AAR approval and member departure cleanup', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zarts-test-'));
  const databasePath = path.join(directory, 'zarts-test.db');

  try {
    await database.initializeDatabase({ url: `file:${databasePath}` });
    const applied = await runMigrations();
    assert.deepEqual(applied, ['001', '002', '003']);

    await ensureMember('submitter', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('participant', 'guild-1', '2026-01-01T00:00:00.000Z');
    await ensureMember('reviewer', 'guild-1', '2026-01-01T00:00:00.000Z');

    const reportId = await createAarReport({
      submitterId: 'submitter',
      guildId: 'guild-1',
      gameMode: 'Operations',
      operationName: 'Test Operation',
      difficulty: 'Average',
      pointsPerParticipant: 5,
      participantIds: ['participant'],
      details: { participantIds: ['submitter', 'participant'] },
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
    assert.equal(await getMemberAarPoints('submitter'), 5);
    assert.equal(await getMemberAarPoints('participant'), 5);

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

    const deleted = await deleteMemberData('participant');
    assert.equal(deleted, true);
    assert.equal(await getMemberAarPoints('participant'), 0);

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
      participantIds: ['submitter']
    });
  } finally {
    await database.closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
