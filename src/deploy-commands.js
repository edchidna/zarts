'use strict';

const { REST, Routes, SlashCommandBuilder } = require('discord.js');
const { loadConfig } = require('./config/env');

async function deployCommands() {
  const config = loadConfig();
  const commands = [
    new SlashCommandBuilder()
      .setName('ping')
      .setDescription('Check whether Zarts is online.'),
    new SlashCommandBuilder()
      .setName('help')
      .setDescription('Show available Zarts commands.')
  ].map(command => command.toJSON());

  const rest = new REST({ version: '10' }).setToken(config.discord.token);
  await rest.put(
    Routes.applicationGuildCommands(config.discord.clientId, config.discord.guildId),
    { body: commands }
  );

  console.log(`Deployed ${commands.length} Zarts command(s) to the configured server.`);
}

deployCommands().catch(error => {
  console.error('Could not deploy Zarts commands:', error);
  process.exitCode = 1;
});
