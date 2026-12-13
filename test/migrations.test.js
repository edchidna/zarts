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
