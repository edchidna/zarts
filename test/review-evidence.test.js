'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { fetchReviewEvidenceAttachments } = require('../src/discord/review-evidence');

test('review evidence is verified from fetched Components V2 media gallery items', async () => {
  const message = { id: 'review-message', deleted: false, async delete() { this.deleted = true; } };
  const channel = {
    messages: {
      async fetch(id) {
        assert.equal(id, message.id);
        return {
          components: [{
            components: [{
              type: 12,
              items: [
                { media: { data: { attachment_id: 'file-1', url: 'https://cdn.example/one.png', content_type: 'image/png' } } },
                { media: { data: { attachment_id: 'file-2', url: 'https://cdn.example/two.png', content_type: 'image/png' } } }
              ]
            }]
          }]
        };
      }
    }
  };
  const preparedFiles = [
    { name: 'one.png', size: 100, contentType: 'image/png' },
    { name: 'two.png', size: 200, contentType: 'image/png' }
  ];

  const evidence = await fetchReviewEvidenceAttachments(channel, message, preparedFiles, 'AAR');

  assert.deepEqual(evidence, [
    { id: 'file-1', name: 'one.png', url: 'https://cdn.example/one.png', contentType: 'image/png', size: 100 },
    { id: 'file-2', name: 'two.png', url: 'https://cdn.example/two.png', contentType: 'image/png', size: 200 }
  ]);
  assert.equal(message.deleted, false);
});

test('review evidence mismatch deletes the unverified review message', async () => {
  const message = { id: 'review-message', deleted: false, async delete() { this.deleted = true; } };
  const channel = {
    messages: {
      async fetch() {
        return { components: [{ components: [{ type: 12, items: [] }] }] };
      }
    }
  };

  await assert.rejects(
    fetchReviewEvidenceAttachments(channel, message, [{ name: 'missing.png', size: 10 }], 'AAR'),
    /could not be verified/
  );
  assert.equal(message.deleted, true);
});
