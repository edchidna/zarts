'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createClient } = require('@libsql/client');
const {
  createLogicalBackup,
  restoreLogicalBackup
} = require('../src/database/backup');

test('logical backup restores schema, data and foreign-key relationships into an empty database', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zarts-backup-'));
  const source = createClient({ url: 'file:' + path.join(directory, 'source.db') });
  const target = createClient({ url: 'file:' + path.join(directory, 'target.db') });

  try {
    await source.execute('PRAGMA foreign_keys = ON');
    await source.execute(`
      CREATE TABLE schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await source.execute({
      sql: 'INSERT INTO schema_migrations (version) VALUES (?)',
      args: ['018']
    });
    await source.execute('CREATE TABLE members (id TEXT PRIMARY KEY, display_name TEXT NOT NULL)');
    await source.execute(`
      CREATE TABLE reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        points REAL NOT NULL
      )
    `);
    await source.execute('CREATE INDEX idx_reports_member ON reports(member_id)');
    await source.execute({
      sql: 'INSERT INTO members (id, display_name) VALUES (?, ?)',
      args: ['member-1', 'Battle Brother']
    });
    await source.execute({
      sql: 'INSERT INTO reports (member_id, points) VALUES (?, ?)',
      args: ['member-1', 9.5]
    });

    const backup = await createLogicalBackup(source);
    assert.equal(backup.format, 'zarts-logical-backup');
    assert.equal(backup.schemaVersion, '018');
    assert.equal(backup.tables.members.length, 1);
    assert.equal(backup.tables.reports.length, 1);

    const preview = await restoreLogicalBackup(target, backup);
    assert.equal(preview.applied, false);
    assert.equal(preview.totalRows, 3);

    const restored = await restoreLogicalBackup(target, backup, { apply: true });
    assert.equal(restored.applied, true);
    assert.equal(restored.totalRows, 3);

    const member = await target.execute({
      sql: 'SELECT display_name FROM members WHERE id = ?',
      args: ['member-1']
    });
    assert.equal(member.rows[0].display_name, 'Battle Brother');

    const report = await target.execute({
      sql: 'SELECT points FROM reports WHERE member_id = ?',
      args: ['member-1']
    });
    assert.equal(Number(report.rows[0].points), 9.5);

    const violations = await target.execute('PRAGMA foreign_key_check');
    assert.equal(violations.rows.length, 0);
  } finally {
    source.close();
    target.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('restore refuses a non-empty target and leaves its existing data untouched', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'zarts-restore-guard-'));
  const source = createClient({ url: 'file:' + path.join(directory, 'source.db') });
  const target = createClient({ url: 'file:' + path.join(directory, 'target.db') });

  try {
    await source.execute('CREATE TABLE schema_migrations (version TEXT PRIMARY KEY)');
    await source.execute({
      sql: 'INSERT INTO schema_migrations (version) VALUES (?)',
      args: ['018']
    });
    await source.execute('CREATE TABLE members (id TEXT PRIMARY KEY)');
    await source.execute({
      sql: 'INSERT INTO members (id) VALUES (?)',
      args: ['backup-member']
    });
    const backup = await createLogicalBackup(source);

    await target.execute('CREATE TABLE existing_data (id TEXT PRIMARY KEY)');
    await target.execute({
      sql: 'INSERT INTO existing_data (id) VALUES (?)',
      args: ['keep-me']
    });

    await assert.rejects(
      () => restoreLogicalBackup(target, backup, { apply: true }),
      /Restore target is not empty/
    );
    const existing = await target.execute('SELECT id FROM existing_data');
    assert.equal(existing.rows[0].id, 'keep-me');
  } finally {
    source.close();
    target.close();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
