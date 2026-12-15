
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const {
  createOrduHistoryCard
} = require('./src/features/orduhistory/card');

async function main() {
  // Create a sample avatar for the preview.
  const avatar = await sharp({
    create: {
      width: 256,
      height: 256,
      channels: 4,
      background: {
        r: 180,
        g: 190,
        b: 200,
        alpha: 1
      }
    }
  }).png().toBuffer();

  const avatarUrl =
    'data:image/png;base64,' + avatar.toString('base64');

  // Render using the actual Zarts card renderer.
  const card = await createOrduHistoryCard({
    displayName: 'Forge Lord Esen Sun-hail',
    rankLine1: 'Forge Lord',
    rankLine2: 'TECHMARINE',
    brotherhoodName: 'Brotherhood of the Forge',
    avatarUrl,
    aarPoints: 125.5,
    geneSeedTotal: 12,
    armouryDataTotal: 24.5,
    honorLayout: {
      layoutMode: 'fixed',
      leftColumn: [
        {
          display_name: 'Veteran of the Chapter',
          display_order: 1,
          count: 1
        },
        {
          display_name: 'Slayer of Tyranids',
          display_order: 2,
          count: 2
        }
      ],
      rightColumn: [
        {
          display_name: 'Honoured Battle-Brother',
          display_order: 3,
          count: 1
        }
      ]
    }
  });

  const outputPath = path.join(__dirname, 'ordu-preview.png');

  fs.writeFileSync(outputPath, card);

  console.log('Preview generated successfully!');
  console.log('File: ' + outputPath);
}

main().catch(error => {
  console.error('Preview generation failed:', error);
  process.exitCode = 1;
});
