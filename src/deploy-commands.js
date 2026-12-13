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
      .setDescription('Show available Zarts commands.'),
    new SlashCommandBuilder()
      .setName('aar-panel')
      .setDescription('Publish the Chapter After Action Report panel.'),
    new SlashCommandBuilder()
      .setName('promotion')
      .setDescription('Promote a Chapter member after checking rank and Trial eligibility.')
      .addUserOption(option =>
        option.setName('member').setDescription('Member receiving the promotion').setRequired(true))
      .addStringOption(option =>
        option.setName('category').setDescription('Rank progression category').setRequired(true)
          .addChoices(
            { name: 'Main Chapter Rank', value: 'main' },
            { name: 'Officer Rank', value: 'officer' },
            { name: 'Auxiliary Department Rank', value: 'auxiliary' }
          ))
      .addStringOption(option =>
        option.setName('rank').setDescription('Target rank key').setRequired(true).setMaxLength(64))
      .addStringOption(option =>
        option.setName('department').setDescription('Required for Auxiliary promotions').setRequired(false)
          .addChoices(
            { name: 'Techmarines', value: 'techmarines' },
            { name: 'Chaplains', value: 'chaplains' },
            { name: 'Stormseers', value: 'stormseers' },
            { name: 'Emchis', value: 'emchis' }
          ))
      .addStringOption(option =>
        option.setName('reason').setDescription('Optional promotion record note').setRequired(false).setMaxLength(500))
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
