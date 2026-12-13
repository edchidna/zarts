'use strict';

const sharp = require('sharp');
const { AttachmentBuilder } = require('discord.js');

const MAX_EVIDENCE_FILES = 6;
const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024;
const IMAGE_EXTENSION = /\.(png|jpe?g|gif|webp)$/i;

function safeEvidenceName(fileName, usedNames) {
  const original = String(fileName || 'evidence')
    .replace(/[\\/]/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_');

  const dot = original.lastIndexOf('.');
  const base = dot > 0 ? original.slice(0, dot) : original;
  const extension = dot > 0 ? original.slice(dot) : '';
  let candidate = original;
  let suffix = 2;

  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${base}-${suffix}${extension}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

async function prepareEvidenceFiles(uploadedFiles) {
  const files = Array.from(uploadedFiles?.values?.() || []);
  if (files.length < 1 || files.length > MAX_EVIDENCE_FILES) {
    throw new RangeError('AAR evidence must contain between one and six files.');
  }

  const usedNames = new Set();
  const prepared = [];

  for (const file of files) {
    if (
      !Number.isSafeInteger(file.size) ||
      file.size < 1 ||
      file.size > MAX_EVIDENCE_BYTES
    ) {
      throw new RangeError(`Evidence file "${file.name}" must be between 1 byte and 10 MB.`);
    }

    const response = await fetch(file.url, {
      signal: AbortSignal.timeout(30_000)
    });
    if (!response.ok) {
      throw new Error(`Could not download evidence file "${file.name}".`);
    }

    const contentLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_EVIDENCE_BYTES) {
      throw new RangeError(`Evidence file "${file.name}" exceeds 10 MB.`);
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 1 || buffer.length > MAX_EVIDENCE_BYTES) {
      throw new RangeError(`Evidence file "${file.name}" has an invalid size.`);
    }

    prepared.push({
      name: safeEvidenceName(file.name, usedNames),
      originalName: file.name,
      originalUrl: file.url,
      contentType: file.contentType || null,
      size: buffer.length,
      buffer
    });
  }

  return prepared;
}

async function createEvidenceCollage(files) {
  const images = files.filter(file => IMAGE_EXTENSION.test(file.name));
  if (images.length === 0) return null;

  const columns = 3;
  const cellWidth = 400;
  const cellHeight = 300;
  const padding = 12;
  const rows = Math.ceil(images.length / columns);
  const composites = [];

  for (let i = 0; i < images.length; i++) {
    const processed = await sharp(images[i].buffer)
      .rotate()
      .resize(cellWidth - padding * 2, cellHeight - padding * 2, {
        fit: 'contain',
        background: '#202225'
      })
      .png()
      .toBuffer();

    composites.push({
      input: processed,
      left: (i % columns) * cellWidth + padding,
      top: Math.floor(i / columns) * cellHeight + padding
    });
  }

  return sharp({
    create: {
      width: columns * cellWidth,
      height: rows * cellHeight,
      channels: 3,
      background: '#202225'
    }
  }).composite(composites).png().toBuffer();
}

async function archiveEvidenceFiles(thread, files) {
  const archived = [];

  for (const file of files) {
    const message = await thread.send({
      files: [new AttachmentBuilder(file.buffer, { name: file.name })],
      allowedMentions: { parse: [] }
    });
    const attachment = message.attachments.first();
    if (!attachment?.url) {
      throw new Error(`Discord did not return an archived URL for "${file.name}".`);
    }
    archived.push({
      fileName: file.name,
      fileUrl: attachment.url,
      contentType: attachment.contentType || file.contentType,
      fileSize: file.size
    });
  }

  return archived;
}

module.exports = {
  MAX_EVIDENCE_FILES,
  MAX_EVIDENCE_BYTES,
  prepareEvidenceFiles,
  createEvidenceCollage,
  archiveEvidenceFiles
};
