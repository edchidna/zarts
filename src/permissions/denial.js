'use strict';

async function denyInteraction(interaction) {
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
