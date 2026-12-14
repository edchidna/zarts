'use strict';

/**
 * Re-fetches a Components V2 review card and verifies the original files
 * through the media-gallery attachment references, matching Servitor's
 * established review workflow.
 */
async function fetchReviewEvidenceAttachments(channel, message, preparedFiles, label = 'review') {
  const fetchedMessage = await channel.messages.fetch(message.id);
  const galleryItems = fetchedMessage.components
    .flatMap(container => container.components || [])
    .filter(component => component.type === 12)
    .flatMap(gallery => gallery.items || []);

  const evidence = galleryItems.map((item, index) => {
    const media = item.media?.data;
    return {
      id: media?.attachment_id || media?.id || null,
      name: preparedFiles[index]?.name || null,
      url: media?.url || null,
      contentType: media?.content_type || preparedFiles[index]?.contentType || null,
      size: preparedFiles[index]?.size || 0
    };
  });

  const attachmentsMatch = evidence.length === preparedFiles.length &&
    evidence.every((file, index) =>
      file.id &&
      file.url &&
      file.name === preparedFiles[index].name
    );

  if (!attachmentsMatch) {
    await message.delete().catch(() => {});
    throw new Error(`The original evidence attachments could not be verified on the ${label} review card.`);
  }

  return evidence;
}


function restoreReviewEvidenceAttachmentIds(message, evidence) {
  const galleryItems = (message?.components || [])
    .flatMap(container => container.components || [])
    .filter(component => component.type === 12)
    .flatMap(gallery => gallery.items || []);

  return (Array.isArray(evidence) ? evidence : []).map((file, index) => {
    const media = galleryItems[index]?.media?.data;
    return {
      ...file,
      id: file.id || media?.attachment_id || media?.id || null,
      url: media?.url || file.url
    };
  });
}

module.exports = { fetchReviewEvidenceAttachments, restoreReviewEvidenceAttachmentIds };
