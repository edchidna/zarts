'use strict';

const { execute } = require('../client');

async function getSetting(key) {
  const result = await execute({
    sql: 'SELECT setting_value FROM bot_settings WHERE setting_key = ?',
    args: [key]
  });
  return result.rows[0] ? String(result.rows[0].setting_value) : null;
}

async function setSetting(key, value) {
  await execute({
    sql: `
      INSERT INTO bot_settings (setting_key, setting_value)
      VALUES (?, ?)
      ON CONFLICT(setting_key) DO UPDATE SET
        setting_value = excluded.setting_value,
        updated_at = CURRENT_TIMESTAMP
    `,
    args: [key, String(value)]
  });
}

module.exports = { getSetting, setSetting };
