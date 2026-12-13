'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { loadDatabaseConfig } = require('../src/config/env');
const database = require('../src/database/client');
const { restoreLogicalBackup } = require('../src/database/backup');

async function main() {
  const inputArgument = process.argv.slice(2).find(value => !value.startsWith('--'));
  if (!inputArgument) {
    throw new Error('Usage: npm run restore -- <backup-file.json> [--apply]');
  }

  const inputPath = path.resolve(inputArgument);
  const apply = process.argv.includes('--apply');
  if (!fs.existsSync(inputPath)) {
    throw new Error('Backup file does not exist: ' + inputPath);
  }

  const backup = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const config = loadDatabaseConfig();

  await database.initializeDatabase(config);
  try {
    const result = await restoreLogicalBackup(database.getClient(), backup, { apply });
    console.log(apply ? 'Zarts restore completed successfully.' : 'Zarts restore dry run completed.');
    console.log('Backup schema version: ' + result.schemaVersion);
    console.log('Tables: ' + Object.keys(result.tableCounts).length);
    console.log('Rows to restore: ' + result.totalRows);
    for (const [tableName, count] of Object.entries(result.tableCounts)) {
      console.log('  ' + tableName + ': ' + count);
    }

    if (!apply) {
      console.log('No data was changed. Add --apply to restore into this empty database.');
    }
  } finally {
    await database.closeDatabase();
  }
}

main().catch(error => {
  console.error('Zarts restore failed:', error);
  process.exitCode = 1;
});
