'use strict';

const { recordPermissionDenial } = require('../database/repositories/audit');

async function denyInteraction(interaction, reason = 'permission_denied') {
  try {
    await recordPermissionDenial(interaction, reason);
  } catch (error) {
    console.error('Could not record a permission denial:', error);
  }

  const payload = {
    content: 'You do not have permission to use this command.',
    ephemeral: true
  };

  if (interaction.deferred || interaction.replied) {
    await interaction.followUp(payload);
  } else {
    await interaction.reply(payload);
  }
}

module.exports = { denyInteraction };
