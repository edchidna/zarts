'use strict';

const { execute } = require('../client');

async function getMemberProfile(userId) {
  const result = await execute({
    sql: `
      SELECT user_id, main_rank_key, officer_rank_key,
             auxiliary_department_key, auxiliary_rank_key, joined_at
      FROM members
      WHERE user_id = ? AND membership_status = 'active'
    `,
    args: [userId]
  });
  return result.rows[0] || null;
}

function readResourceDetails(rows) {
  let geneSeed = 0;
  let armouryData = 0;

  for (const row of rows) {
    try {
      const details = JSON.parse(row.details_json || '{}');
      if (details.geneSeed === 'Yes' || details.geneSeed === true) geneSeed += 1;
      const amount = Number(details.armouryData);
      if (Number.isFinite(amount) && amount > 0) armouryData += amount;
    } catch {
      // Ignore malformed historical detail payloads rather than failing the profile.
    }
  }

  return { geneSeed, armouryData };
}

async function getMemberResourceTotals(userId) {
  const [aar, hunts] = await Promise.all([
    execute({
      sql: `
        SELECT r.details_json
        FROM aar_reports r
        INNER JOIN aar_participants p ON p.report_id = r.id
        WHERE p.user_id = ? AND r.status = 'approved'
      `,
      args: [userId]
    }),
    execute({
      sql: `
        SELECT h.details_json
        FROM hunt_submissions h
        INNER JOIN hunt_participants p ON p.submission_id = h.id
        WHERE p.user_id = ? AND h.status = 'approved'
      `,
      args: [userId]
    })
  ]);

  const totals = readResourceDetails([...aar.rows, ...hunts.rows]);
  return totals;
}

module.exports = {
  getMemberProfile,
  getMemberResourceTotals
};
