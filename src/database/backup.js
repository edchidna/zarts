'use strict';

const BACKUP_FORMAT = 'zarts-logical-backup';
const BACKUP_FORMAT_VERSION = 1;

function quoteIdentifier(value) {
  return '"' + String(value).replaceAll('"', '""') + '"';
}

function serializeValue(value) {
  if (typeof value === 'bigint') {
    return { __zartsBackupType: 'bigint', value: value.toString() };
  }
  if (value instanceof Uint8Array) {
    return {
      __zartsBackupType: 'bytes',
      value: Buffer.from(value).toString('base64')
    };
  }
  return value;
}

function deserializeValue(value) {
  if (!value || typeof value !== 'object' || !value.__zartsBackupType) {
    return value;
  }
  if (value.__zartsBackupType === 'bigint') return BigInt(value.value);
  if (value.__zartsBackupType === 'bytes') return new Uint8Array(Buffer.from(value.value, 'base64'));
  throw new Error('Backup contains an unsupported typed value.');
}

async function getSchemaVersion(client) {
  const table = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'"
  );
  if (table.rows.length === 0) {
    throw new Error('The source database does not contain schema_migrations.');
  }
  const result = await client.execute(
    'SELECT version FROM schema_migrations ORDER BY CAST(version AS INTEGER) DESC LIMIT 1'
  );
  return result.rows[0] ? String(result.rows[0].version) : '0';
}

async function createLogicalBackup(client) {
  const schemaResult = await client.execute(`
    SELECT type, name, sql
    FROM sqlite_master
    WHERE name NOT LIKE 'sqlite_%'
      AND sql IS NOT NULL
      AND type IN ('table', 'index', 'trigger', 'view')
    ORDER BY
      CASE type
        WHEN 'table' THEN 1
        WHEN 'index' THEN 2
        WHEN 'trigger' THEN 3
        WHEN 'view' THEN 4
        ELSE 5
      END,
      name
  `);

  const schema = schemaResult.rows.map(row => ({
    type: String(row.type),
    name: String(row.name),
    sql: String(row.sql)
  }));
  const tableNames = schema
    .filter(object => object.type === 'table')
    .map(object => object.name)
    .sort();

  const tables = {};
  for (const tableName of tableNames) {
    const result = await client.execute('SELECT * FROM ' + quoteIdentifier(tableName));
    tables[tableName] = result.rows.map(row =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, serializeValue(value)]))
    );
  }

  return {
    format: BACKUP_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    createdAt: new Date().toISOString(),
    schemaVersion: await getSchemaVersion(client),
    schema,
    tableNames,
    tables
  };
}

function validateBackup(backup) {
  if (!backup || backup.format !== BACKUP_FORMAT) {
    throw new Error('This file is not a Zarts logical backup.');
  }
  if (backup.formatVersion !== BACKUP_FORMAT_VERSION) {
    throw new Error('Unsupported Zarts backup format version: ' + backup.formatVersion);
  }
  if (!Array.isArray(backup.schema) || !backup.tables || typeof backup.tables !== 'object') {
    throw new Error('The Zarts backup is missing schema or table data.');
  }

  const validTypes = new Set(['table', 'index', 'trigger', 'view']);
  for (const object of backup.schema) {
    if (
      !object ||
      !validTypes.has(object.type) ||
      typeof object.name !== 'string' ||
      typeof object.sql !== 'string' ||
      !object.sql.trim()
    ) {
      throw new Error('The Zarts backup contains an invalid schema object.');
    }
  }

  const schemaTables = backup.schema
    .filter(object => object.type === 'table')
    .map(object => object.name)
    .sort();
  const dataTables = Object.keys(backup.tables).sort();
  const declaredTables = Array.isArray(backup.tableNames) ? [...backup.tableNames].sort() : [];

  if (!schemaTables.includes('schema_migrations')) {
    throw new Error('The backup does not contain schema_migrations.');
  }
  if (backup.schemaVersion === undefined || backup.schemaVersion === null) {
    throw new Error('The backup does not contain a schema version.');
  }

  if (
    schemaTables.length !== dataTables.length ||
    schemaTables.some((name, index) => name !== dataTables[index]) ||
    schemaTables.some((name, index) => name !== declaredTables[index])
  ) {
    throw new Error('The backup table data does not match its schema table list.');
  }

  for (const tableName of schemaTables) {
    if (!Array.isArray(backup.tables[tableName])) {
      throw new Error('Backup rows for table ' + tableName + ' are invalid.');
    }
  }
}

async function restoreLogicalBackup(client, backup, options = {}) {
  validateBackup(backup);
  const apply = options.apply === true;

  const existingResult = await client.execute(`
    SELECT type, name
    FROM sqlite_master
    WHERE name NOT LIKE 'sqlite_%'
      AND type IN ('table', 'index', 'trigger', 'view')
    ORDER BY type, name
  `);
  if (existingResult.rows.length > 0) {
    throw new Error(
      'Restore target is not empty. Restore only into a newly created empty database; existing data was not changed.'
    );
  }

  const tableCounts = Object.fromEntries(
    backup.tableNames.map(name => [name, backup.tables[name].length])
  );
  const totalRows = Object.values(tableCounts).reduce((sum, count) => sum + count, 0);

  if (!apply) {
    return {
      applied: false,
      schemaVersion: String(backup.schemaVersion),
      tableCounts,
      totalRows,
      schemaObjects: backup.schema.length
    };
  }

  let activeTable = 'schema';
  try {
    await client.execute('PRAGMA foreign_keys = OFF');

    const tableObjects = backup.schema.filter(object => object.type === 'table');
    for (const object of tableObjects) {
      activeTable = object.name + ' schema';
      await client.execute(object.sql);
    }

    for (const tableName of backup.tableNames) {
      const rows = backup.tables[tableName];
      if (rows.length === 0) continue;

      activeTable = tableName;
      const columns = Object.keys(rows[0]);
      if (columns.length === 0) {
        throw new Error('Backup rows in ' + tableName + ' have no columns.');
      }

      const columnSql = columns.map(quoteIdentifier).join(', ');
      const placeholders = columns.map(() => '?').join(', ');
      const insertSql =
        'INSERT INTO ' + quoteIdentifier(tableName) +
        ' (' + columnSql + ') VALUES (' + placeholders + ')';

      const tx = await client.transaction('write');
      let committed = false;
      try {
        for (const row of rows) {
          const rowColumns = Object.keys(row);
          if (
            rowColumns.length !== columns.length ||
            columns.some(column => !Object.prototype.hasOwnProperty.call(row, column))
          ) {
            throw new Error('Rows in ' + tableName + ' do not share a consistent column set.');
          }
          await tx.execute({
            sql: insertSql,
            args: columns.map(column => deserializeValue(row[column]))
          });
        }
        await tx.commit();
        committed = true;
      } catch (error) {
        if (!committed) {
          try {
            await tx.rollback();
          } catch (rollbackError) {
            error.rollbackError = rollbackError;
          }
        }
        throw error;
      } finally {
        tx.close();
      }
    }

    for (const object of backup.schema.filter(item => item.type !== 'table')) {
      activeTable = object.type + ' ' + object.name;
      await client.execute(object.sql);
    }

    await client.execute('PRAGMA foreign_keys = ON');
    const violations = await client.execute('PRAGMA foreign_key_check');
    if (violations.rows.length > 0) {
      throw new Error('Restored database contains ' + violations.rows.length + ' foreign-key violation(s).');
    }

    for (const [tableName, expectedCount] of Object.entries(tableCounts)) {
      const result = await client.execute(
        'SELECT COUNT(*) AS count FROM ' + quoteIdentifier(tableName)
      );
      const actualCount = Number(result.rows[0]?.count || 0);
      if (actualCount !== expectedCount) {
        throw new Error(
          'Row-count verification failed for ' + tableName +
          ': expected ' + expectedCount + ', found ' + actualCount + '.'
        );
      }
    }

    return {
      applied: true,
      schemaVersion: String(backup.schemaVersion),
      tableCounts,
      totalRows,
      schemaObjects: backup.schema.length
    };
  } catch (error) {
    throw new Error(
      'Restore failed while processing ' + activeTable +
      '. The target may be partially restored; discard and recreate this target before retrying. ' +
      error.message,
      { cause: error }
    );
  } finally {
    await client.execute('PRAGMA foreign_keys = ON').catch(() => {});
  }
}

module.exports = {
  createLogicalBackup,
  restoreLogicalBackup,
  validateBackup
};
