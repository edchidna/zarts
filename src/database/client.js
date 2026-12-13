'use strict';

const { createClient } = require('@libsql/client');

let client = null;
let initializationPromise = null;
let closing = false;
let closePromise = null;
let activeOperations = 0;
const operationDrainWaiters = [];

async function initializeDatabase(config) {
  if (!config || typeof config.url !== 'string' || !config.url.trim()) {
    throw new TypeError('A valid database configuration is required.');
  }
  if (closing) throw new Error('Database is currently shutting down.');
  if (client) return client;
  if (initializationPromise) return initializationPromise;

  initializationPromise = (async () => {
    const nextClient = createClient({
      url: config.url,
      ...(config.authToken ? { authToken: config.authToken } : {})
    });

    try {
      await nextClient.execute('PRAGMA foreign_keys = ON');
      const foreignKeys = await nextClient.execute('PRAGMA foreign_keys');
      if (Number(foreignKeys.rows[0]?.foreign_keys) !== 1) {
        throw new Error('Foreign-key enforcement could not be enabled.');
      }
      await nextClient.execute('SELECT 1 AS connected');
      client = nextClient;
      console.log('Zarts database connection established.');
      return client;
    } catch (error) {
      await nextClient.close();
      console.error('Zarts database connection failed:', error.message);
      throw new Error('Could not initialize the Zarts database.', { cause: error });
    } finally {
      initializationPromise = null;
    }
  })();

  return initializationPromise;
}

function getClient() {
  if (!client) {
    throw new Error('Database is not initialized. Await initializeDatabase() first.');
  }
  return client;
}

function beginOperation() {
  if (closing) throw new Error('Database is currently shutting down.');
  activeOperations += 1;
  let finished = false;

  return () => {
    if (finished) return;
    finished = true;
    activeOperations -= 1;
    if (activeOperations === 0) {
      while (operationDrainWaiters.length > 0) {
        operationDrainWaiters.shift()();
      }
    }
  };
}

async function execute(statement, args = []) {
  const finish = beginOperation();
  try {
    if (typeof statement === 'string') {
      if (!statement.trim()) throw new TypeError('SQL must not be empty.');
      return await getClient().execute({ sql: statement, args });
    }
    if (
      statement &&
      typeof statement === 'object' &&
      typeof statement.sql === 'string' &&
      statement.sql.trim() &&
      (statement.args === undefined || Array.isArray(statement.args))
    ) {
      return await getClient().execute(statement);
    }
    throw new TypeError('Expected a SQL string or libSQL statement object.');
  } finally {
    finish();
  }
}

async function batch(statements, mode = 'write') {
  if (!Array.isArray(statements) || statements.length === 0) {
    throw new TypeError('Database batch requires at least one statement.');
  }
  const finish = beginOperation();
  try {
    return await getClient().batch(statements, mode);
  } finally {
    finish();
  }
}

async function withTransaction(callback, mode = 'write') {
  if (typeof callback !== 'function') {
    throw new TypeError('Transaction callback must be a function.');
  }

  const finish = beginOperation();
  let tx;
  try {
    tx = await getClient().transaction(mode);
    const result = await callback(tx);
    await tx.commit();
    return result;
  } catch (error) {
    if (tx) {
      try {
        await tx.rollback();
      } catch (rollbackError) {
        if (error && typeof error === 'object') {
          error.rollbackError = rollbackError;
        } else {
          throw new AggregateError(
            [new Error(String(error)), rollbackError],
            'Database transaction failed and rollback also failed.'
          );
        }
      }
    }
    throw error;
  } finally {
    if (tx) tx.close();
    finish();
  }
}

async function closeDatabase() {
  if (closePromise) return closePromise;

  closing = true;
  closePromise = (async () => {
    if (initializationPromise) {
      try {
        await initializationPromise;
      } catch {
        // Continue shutdown after an initialization failure.
      }
    }
    if (activeOperations > 0) {
      await new Promise(resolve => operationDrainWaiters.push(resolve));
    }
    if (client) {
      await client.close();
      client = null;
    }
  })();

  try {
    await closePromise;
  } finally {
    closePromise = null;
    closing = false;
  }
}

module.exports = {
  initializeDatabase,
  getClient,
  execute,
  batch,
  withTransaction,
  closeDatabase
};
