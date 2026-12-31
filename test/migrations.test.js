'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { splitMigrationStatements } = require('../src/database/migrations');

test('migration splitter removes leading comments before each SQL statement', () => {
  const statements = splitMigrationStatements(`
-- first statement description
CREATE TABLE example (id INTEGER PRIMARY KEY);

-- second statement description
INSERT INTO example (id) VALUES (1);
`);

  assert.deepEqual(statements, [
    'CREATE TABLE example (id INTEGER PRIMARY KEY)',
    'INSERT INTO example (id) VALUES (1)'
  ]);
});

test('migration splitter ignores empty and comment-only statements', () => {
  assert.deepEqual(
    splitMigrationStatements('-- comment only;\n;\nSELECT 1;'),
    ['SELECT 1']
  );
});

test('Laurel Honors configure slots six through eight with their matching names, descriptions and icons', () => {
  const migration = require('../src/database/migrations')
    .discoverMigrations()
    .find(item => item.version === '037');

  assert.ok(migration, 'Laurel Honor migration should be discovered');
  const statements = splitMigrationStatements(migration.sql);
  assert.equal(statements.length, 3);

  assert.match(statements[0], /display_name = 'Green Laurels'/);
  assert.match(statements[0], /Awarded to brothers who demonstrate exceptional skill, initiative, and dedication to the Ordu\./);
  assert.match(statements[0], /assets\/honors\/Green Laurels\.png/);
  assert.match(statements[0], /WHERE honor_key = 'honor_6'/);

  assert.match(statements[1], /display_name = 'Crimson Laurels'/);
  assert.match(statements[1], /Awarded to brothers whose exceptional achievements go beyond ordinary expectations\./);
  assert.match(statements[1], /assets\/honors\/Crimson Laurels\.png/);
  assert.match(statements[1], /WHERE honor_key = 'honor_7'/);

  assert.match(statements[2], /display_name = 'Gold Laurels'/);
  assert.match(statements[2], /The highest of the three Laurel distinctions, bestowed upon brothers whose service and accomplishments have left an extraordinary mark upon the Ordu Jaghatai\./);
  assert.match(statements[2], /assets\/honors\/Gold Laurels\.png/);
  assert.match(statements[2], /WHERE honor_key = 'honor_8'/);
});
