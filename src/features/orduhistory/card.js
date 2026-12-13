'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { Resvg } = require('@resvg/resvg-js');
const { renderOrduHistorySvg } = require('./renderer');

const PROJECT_ROOT = path.resolve(__dirname, '../../../');
const ASSETS_DIRECTORY = path.join(PROJECT_ROOT, 'assets');

function escapeSvgText(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function fetchAvatar(avatarUrl) {
  const maximumAvatarBytes = 5 * 1024 * 1024;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);

  try {
    const response = await fetch(avatarUrl, { signal: controller.signal });
    if (!response.ok) throw new Error('Avatar request failed with HTTP ' + response.status + '.');

    const contentType = response.headers.get('content-type') || '';
    if (!/^image\/(?:png|jpe?g|webp|gif)$/i.test(contentType)) {
      throw new Error('Avatar response has unsupported type: ' + contentType + '.');
    }

    const contentLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > maximumAvatarBytes) {
      throw new Error('Avatar response exceeds the 5 MB size limit.');
    }
    if (!response.body) throw new Error('Avatar response has no readable body.');

    const reader = response.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maximumAvatarBytes) {
          await reader.cancel();
          throw new Error('Avatar response exceeds the 5 MB size limit.');
        }
        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
    }
    return Buffer.concat(chunks, totalBytes);
  } finally {
    clearTimeout(timeout);
  }
}

function formatPoints(value) {
  return Number(Number(value || 0).toFixed(2)).toString();
}

function formatArmouryData(value) {
  return Number(Number(value || 0).toFixed(1)).toString();
}

function createHonorColumnSvg(items, x) {
  return items.map((item, index) => {
    if (!item) return '';
    const y = 610 + (index * 42);
    const name = (item.display_name || ('Honor Slot ' + item.display_order)) +
      (Number(item.count || 1) > 1 ? ' ×' + item.count : '');
    return '<text x="' + (x + 48) + '" y="' + y + '" fill="#f3f0e8" ' +
      'stroke="#0a1721" stroke-width="1.5" stroke-linejoin="round" ' +
      'paint-order="stroke fill" font-family="Pirata One, sans-serif" ' +
      'font-size="28" font-weight="700">' + escapeSvgText(name) + '</text>';
  }).join('');
}

async function createHonorIconLayers(items, x) {
  const layers = [];
  const honorsDirectory = path.resolve(ASSETS_DIRECTORY, 'honors');

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (!item?.icon_url) continue;

    const iconPath = path.resolve(PROJECT_ROOT, item.icon_url);
    if (
      !iconPath.startsWith(honorsDirectory + path.sep) ||
      !fs.existsSync(iconPath)
    ) {
      continue;
    }

    try {
      const iconBuffer = await sharp(iconPath, { limitInputPixels: 4_000_000 })
        .resize(32, 32, { fit: 'contain' })
        .png()
        .toBuffer();
      layers.push({
        input: iconBuffer,
        left: x,
        top: 583 + (index * 42)
      });
    } catch (error) {
      console.error('Could not load OrduHistory Honor icon:', error.message);
    }
  }

  return layers;
}

async function createFangIconLayers(armouryDataTotal) {
  const armouryTotal = Math.max(0, Number(armouryDataTotal) || 0);
  const fangCounts = {
    brass: Math.floor(armouryTotal / 750),
    silver: Math.floor(armouryTotal / 1250),
    gold: Math.floor(armouryTotal / 1750),
    rustic: Math.floor(armouryTotal / 3000)
  };

  const fangImages = [
    { file: 'Brass Wolf Fang.png', count: fangCounts.brass },
    { file: 'Silver Wolf Fang.png', count: fangCounts.silver },
    { file: 'Gold Wolf Fang.png', count: fangCounts.gold },
    { file: 'Rustic Wolf Fang.png', count: fangCounts.rustic }
  ];

  const layers = [];
  let currentX = 85;
  const iconSize = 75;
  const pairGap = -20;
  const pairSpacing = -20;
  const iconY = 875;

  for (const fang of fangImages) {
    if (fang.count <= 0) continue;
    const imagePath = path.join(ASSETS_DIRECTORY, fang.file);
    if (!fs.existsSync(imagePath)) continue;

    try {
      const imageBuffer = await sharp(imagePath, { limitInputPixels: 4_000_000 })
        .resize(iconSize, iconSize, { fit: 'contain' })
        .png()
        .toBuffer();
      layers.push({ input: imageBuffer, left: currentX, top: iconY });

      const countSvg = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="55" height="' + iconSize + '">' +
        '<text x="0" y="35" fill="#f3f0e8" stroke="#0a1721" stroke-width="1.5" ' +
        'stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" ' +
        'font-size="25" font-weight="700">x' + fang.count + '</text></svg>'
      );
      const countBuffer = Buffer.from(new Resvg(countSvg, {
        font: {
          fontFiles: [path.join(ASSETS_DIRECTORY, 'fonts', 'PirataOne-Regular.ttf')],
          loadSystemFonts: true
        }
      }).render().asPng());

      layers.push({
        input: countBuffer,
        left: currentX + iconSize + pairGap,
        top: iconY
      });
      currentX += iconSize + pairGap + 55 + pairSpacing;
    } catch (error) {
      console.error('Could not load OrduHistory Armoury Data artwork:', error.message);
    }
  }

  return layers;
}

async function createOrduHistoryCard({
  displayName,
  rankLine1,
  rankLine2 = '',
  brotherhoodName,
  avatarUrl,
  aarPoints,
  geneSeedTotal,
  armouryDataTotal,
  honorLayout
}) {
  const width = 1600;
  const height = 1000;
  const avatarSize = 180;
  const backgroundPath = path.join(ASSETS_DIRECTORY, 'saga-background.png');

  if (!fs.existsSync(backgroundPath)) {
    throw new Error('The original OrduHistory background asset is missing.');
  }

  const backgroundBuffer = await sharp(backgroundPath, {
    limitInputPixels: width * height
  }).resize(width, height, { fit: 'cover' }).png().toBuffer();

  const darkOverlay = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '">' +
    '<rect width="100%" height="100%" fill="#000000" opacity="0.72"/></svg>'
  );
  const darkenedBackground = await sharp(backgroundBuffer)
    .composite([{ input: darkOverlay }])
    .png()
    .toBuffer();

  const safeName = Array.from(String(displayName || 'Unknown Member').replace(/\s+/g, ' ').trim());
  const maximumNameLength = 42;
  const nameText = safeName.length > maximumNameLength
    ? safeName.slice(0, maximumNameLength - 1).join('') + '…'
    : safeName.join('');
  const nameFontSize = Math.max(
    48,
    Math.min(81, Math.floor(1120 / Math.max(1, nameText.length * 0.58)))
  );

  const rankFontSize = Math.max(32, Math.min(49, Math.floor(900 / Math.max(1, String(rankLine1 || 'Neophyte').length * 0.58))));
  const rankTwo = rankLine2 ? escapeSvgText(rankLine2) : '';
  const rankOne = escapeSvgText(rankLine1 || 'Neophyte');
  const safeBrotherhood = escapeSvgText(brotherhoodName || '—');
  const brotherhoodFontSize = Math.max(28, Math.min(45, Math.floor(980 / Math.max(1, String(brotherhoodName || '—').length * 0.58))));

  const honorLeftItems = honorLayout?.leftColumn || [];
  const honorRightItems = honorLayout?.rightColumn || [];
  const honorLeftSvg = createHonorColumnSvg(honorLeftItems, 840);
  const honorRightSvg = createHonorColumnSvg(honorRightItems, 1160);

  const [honorLeftLayers, honorRightLayers, fangLayers] = await Promise.all([
    createHonorIconLayers(honorLeftItems, 840),
    createHonorIconLayers(honorRightItems, 1160),
    createFangIconLayers(armouryDataTotal)
  ]);

  const cardSvg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height + '">' +
    '<defs><linearGradient id="nameGradient" x1="35%" y1="35%" x2="75%" y2="75%">' +
    '<stop offset="0%" stop-color="#A9C8E6"/><stop offset="100%" stop-color="#59c5e9"/>' +
    '</linearGradient></defs>' +
    '<path d="M0 0H1600V18H0Z" fill="#E3f2fc"/>' +
    '<path d="M1150 0H1600V450L1400 650Z" fill="#ffffff" opacity=".025"/>' +
    '<rect x="70" y="70" width="1460" height="230" rx="28" fill="#aeaeae" opacity=".045"/>' +
    '<circle cx="166" cy="166" r="104" fill="#587a9d" opacity=".7"/>' +
    '<text x="310" y="153" fill="url(#nameGradient)" font-family="Pirata One, sans-serif" font-size="' + nameFontSize + '" font-weight="700">' + escapeSvgText(nameText) + '</text>' +
    '<text x="314" y="215" fill="#b9c5bd" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="' + rankFontSize + '" font-weight="400">Rank: ' + rankOne + '</text>' +
    (rankTwo ? '<text x="314" y="270" fill="#b9c5bd" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="39" font-weight="400">' + rankTwo + '</text>' : '') +
    '<text x="110" y="382" fill="#b9c5bd" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="31" font-weight="700" letter-spacing="3">BROTHERHOOD</text>' +
    '<text x="110" y="442" fill="#f3f0e8" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="' + brotherhoodFontSize + '" font-weight="700">' + safeBrotherhood + '</text>' +
    '<text x="840" y="382" fill="#b9c5bd" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="31" font-weight="700" letter-spacing="3">AAR POINTS</text>' +
    '<text x="840" y="442" fill="#f3f0e8" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="49" font-weight="700">' + escapeSvgText(formatPoints(aarPoints)) + '</text>' +
    '<path d="M110 475H1490" stroke="#71827a" stroke-width="2" opacity=".45"/>' +
    '<text x="110" y="550" fill="#b9c5bd" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="31" font-weight="700" letter-spacing="3">GENE SEED</text>' +
    '<text x="110" y="610" fill="#f3f0e8" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="49" font-weight="700">' + escapeSvgText(geneSeedTotal) + '</text>' +
    '<rect x="90" y="690" width="1420" height="145" rx="24" fill="#aeaeae" opacity=".045"/>' +
    '<text x="110" y="748" fill="#b9c5bd" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="31" font-weight="700" letter-spacing="3">ARMOURY DATA</text>' +
    '<text x="110" y="798" fill="#f3f0e8" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="49" font-weight="700">' + escapeSvgText(formatArmouryData(armouryDataTotal)) + '</text>' +
    '<text x="840" y="550" fill="#A9C8E6" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="31" font-weight="700" letter-spacing="3">AWARDS</text>' +
    honorLeftSvg + honorRightSvg +
    '<path d="M90 875H1510" stroke="#71827a" stroke-width="2" opacity=".55"/>' +
    '<text x="1110" y="85" fill="#A9C8E6" stroke="#0a1721" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" font-family="Pirata One, sans-serif" font-size="31" font-weight="700" letter-spacing="2">WHITE SCARS · ORDU HISTORY</text>' +
    '</svg>'
  );

  let circularAvatar;
  try {
    const avatarBuffer = await fetchAvatar(avatarUrl);
    const resizedAvatar = await sharp(avatarBuffer, {
      limitInputPixels: 16_000_000,
      animated: false
    }).rotate().resize(avatarSize, avatarSize, { fit: 'cover' }).png().toBuffer();

    const circleMask = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + avatarSize + '" height="' + avatarSize + '">' +
      '<circle cx="90" cy="90" r="90" fill="#fff"/></svg>'
    );
    circularAvatar = await sharp(resizedAvatar)
      .composite([{ input: circleMask, blend: 'dest-in' }])
      .png()
      .toBuffer();
  } catch (error) {
    console.error('OrduHistory avatar could not be loaded:', error.message);
    circularAvatar = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180">' +
      '<circle cx="90" cy="90" r="90" fill="#52625c"/>' +
      '<text x="90" y="105" text-anchor="middle" fill="#f3f0e8" stroke="#0a1721" ' +
      'stroke-width="2" stroke-linejoin="round" paint-order="stroke fill" ' +
      'font-family="Pirata One, sans-serif" font-size="54" font-weight="700">WS</text></svg>'
    );
    circularAvatar = Buffer.from(new Resvg(circularAvatar, {
      font: {
        fontFiles: [path.join(ASSETS_DIRECTORY, 'fonts', 'PirataOne-Regular.ttf')],
        loadSystemFonts: true
      }
    }).render().asPng());
  }

  const cardDesign = await renderOrduHistorySvg(cardSvg);
  return sharp(darkenedBackground, {
    limitInputPixels: width * height
  }).composite([
    { input: cardDesign },
    ...honorLeftLayers,
    ...honorRightLayers,
    ...fangLayers,
    { input: circularAvatar, left: 76, top: 76 }
  ]).png().toBuffer();
}

module.exports = {
  createOrduHistoryCard,
  escapeSvgText,
  formatPoints,
  formatArmouryData
};
