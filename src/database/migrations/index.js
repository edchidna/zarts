'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execute, withTransaction } = require('../client');

const MIGRATIONS_DIRECTORY = __dirname;

function splitMigrationStatements(sql) {
  return String(sql)
    .split(';')
    .map(statement => statement
      .split(/\\r?\\n/)
      .filter(line => !line.trimStart().startsWith('--'))
      .join('\\n')
      .trim()
    )
    .filter(Boolean);
}

function discoverMigrations() {
  return fs.readdirSync(MIGRATIONS_DIRECTORY)
    .filter(file => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
    .sort()
    .map(file => ({
      version: file.slice(0, file.indexOf('_')),
      file,
      sql: fs.readFileSync(path.join(MIGRATIONS_DIRECTORY, file), 'utf8')
    }));
}

async function runMigrations() {
  await execute(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const appliedResult = await execute('SELECT version FROM schema_migrations');
  const applied = new Set(appliedResult.rows.map(row => String(row.version)));
  const migrations = discoverMigrations();

  for (const migration of migrations) {
    if (applied.has(migration.version)) continue;

    await withTransaction(async tx => {
      // SQL files contain fixed, reviewed migration statements only.
      const statements = splitMigrationStatements(migration.sql);

      for (const sql of statements) {
        try {
          await tx.execute(sql);
        } catch (error) {
          const excerpt = sql.replace(/\s+/g, ' ').slice(0, 240);
          throw new Error(
            `Migration ${migration.version} failed while executing: ${excerpt}. Cause: ${error.message}`,
            { cause: error }
          );
        }
      }

      await tx.execute({
        sql: 'INSERT INTO schema_migrations (version) VALUES (?)',
        args: [migration.version]
      });
    });

    console.log(`Applied Zarts database migration ${migration.version}.`);
  }

  return migrations.map(migration => migration.version);
}

module.exports = { runMigrations, discoverMigrations, splitMigrationStatements };
