'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { renderPromotionDecree } = require('../src/features/promotions/decree');

test('promotion decree includes the promoted member, rank, selected affiliation and signer', () => {
  const rendered = renderPromotionDecree(
    'PROMOTION DECREE\\n{{MEMBER}} is elevated to {{RANK}} of {{BROTHERHOOD}}.\\nSigned by {{SIGNER}}, {{SIGNER_RANK}}.\\nFor the Emperor and the Khan!',
    {
      user_id: 'member-1',
      rank_name: 'Battle-Brother',
      affiliation_name: 'Firefist Brotherhood',
      actor_user_id: 'officer-1',
      actor_rank_name: 'High Officer'
    }
  );
  assert.equal(
    rendered,
    'PROMOTION DECREE\\n<@member-1> is elevated to Battle-Brother of Firefist Brotherhood.\\nSigned by <@officer-1>, High Officer.\\nFor the Emperor and the Khan!'
  );
});

test('promotion decree refuses incomplete approved templates', () => {
  assert.throws(
    () => renderPromotionDecree('A promotion message without required fields.', {
      user_id: 'member-1',
      rank_name: 'Battle-Brother',
      affiliation_name: 'Firefist Brotherhood',
      actor_user_id: 'officer-1',
      actor_rank_name: 'High Officer'
    }),
    /missing required placeholder/
  );
});
