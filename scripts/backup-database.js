'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { loadDatabaseConfig } = require('../src/config/env');
const database = require('../src/database/client');
const { createLogicalBackup } = require('../src/database/backup');

function makeDefaultBackupPath() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return path.resolve(process.cwd(), 'backups', 'zarts-backup-' + stamp + '.json');
}

async function main() {
  const outputPath = path.resolve(process.argv[2] || makeDefaultBackupPath());
  const config = loadDatabaseConfig();

  await database.initializeDatabase(config);
  try {
    const backup = await createLogicalBackup(database.getClient());
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, JSON.stringify(backup, null, 2), {
      encoding: 'utf8',
      flag: 'wx'
    });

    const totalRows = Object.values(backup.tables)
      .reduce((sum, rows) => sum + rows.length, 0);
    console.log('Zarts backup created successfully.');
    console.log('File: ' + outputPath);
    console.log('Schema version: ' + backup.schemaVersion);
    console.log('Tables: ' + backup.tableNames.length);
    console.log('Rows: ' + totalRows);
  } finally {
    await database.closeDatabase();
  }
}

main().catch(error => {
  console.error('Zarts backup failed:', error);
  process.exitCode = 1;
});
