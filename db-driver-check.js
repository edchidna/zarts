
const { createClient } = require('@libsql/client');

(async () => {
  const db = createClient({ url: 'file::memory:' });

  try {
    await db.execute('PRAGMA foreign_keys = ON');
    await db.execute(
      'CREATE TABLE test (id INTEGER PRIMARY KEY)'
    );
    await db.execute(
      'INSERT INTO test DEFAULT VALUES'
    );

    const result = await db.execute(
      'SELECT COUNT(*) AS total FROM test'
    );

    console.log('Database operations completed.');
    console.log('Rows:', Number(result.rows[0].total));
  } finally {
    db.close();
    console.log('Client closed.');
  }
})().catch(error => {
  console.error('FAIL:', error);
  process.exitCode = 1;
});
