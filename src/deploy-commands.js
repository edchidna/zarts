'use strict';

const { REST, Routes, SlashCommandBuilder } = require('discord.js');
const { loadConfig } = require('./config/env');

function buildCommands() {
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
      .setName('aarpoint')
      .setDescription('Add or deduct AAR Points from a Chapter member.')
      .addSubcommand(subcommand =>
        subcommand.setName('add').setDescription('Add AAR Points to a member.')
          .addUserOption(option =>
            option.setName('member').setDescription('Member receiving AAR Points').setRequired(true))
          .addNumberOption(option =>
            option.setName('amount').setDescription('AAR Points to add').setRequired(true).setMinValue(0.5).setMaxValue(1000000))
          .addStringOption(option =>
            option.setName('reason').setDescription('Reason for this adjustment').setRequired(true).setMaxLength(500)))
      .addSubcommand(subcommand =>
        subcommand.setName('deduct').setDescription('Deduct AAR Points from a member.')
          .addUserOption(option =>
            option.setName('member').setDescription('Member losing AAR Points').setRequired(true))
          .addNumberOption(option =>
            option.setName('amount').setDescription('AAR Points to deduct').setRequired(true).setMinValue(0.5).setMaxValue(1000000))
          .addStringOption(option =>
            option.setName('reason').setDescription('Reason for this adjustment').setRequired(true).setMaxLength(500))),
    new SlashCommandBuilder()
      .setName('promotion')
      .setDescription('Promote a Chapter member after checking rank and Trial eligibility.')
      .addSubcommand(subcommand =>
        subcommand.setName('main').setDescription('Promote a main Chapter rank.')
          .addUserOption(option =>
            option.setName('member').setDescription('Member receiving the promotion').setRequired(true))
          .addStringOption(option =>
            option.setName('rank').setDescription('Target main rank').setRequired(true)
              .addChoices(
                { name: 'Veteran', value: 'veteran' },
                { name: 'Bladeguard Veteran', value: 'bladeguard_veteran' },
                { name: 'Sternguard Veteran', value: 'sternguard_veteran' }
              ))
          .addStringOption(option =>
            option.setName('reason').setDescription('Optional promotion record note').setRequired(false).setMaxLength(500)))
      .addSubcommand(subcommand =>
        subcommand.setName('officer').setDescription('Promote an Officer rank.')
          .addUserOption(option =>
            option.setName('member').setDescription('Member receiving the promotion').setRequired(true))
          .addStringOption(option =>
            option.setName('rank').setDescription('Target Officer rank').setRequired(true)
              .addChoices(
                { name: 'Sergeant', value: 'sergeant' },
                { name: 'Veteran Sergeant', value: 'veteran_sergeant' },
                { name: 'Lieutenant', value: 'lieutenant' },
                { name: 'Khan', value: 'khan' }
              ))
          .addStringOption(option =>
            option.setName('reason').setDescription('Optional promotion record note').setRequired(false).setMaxLength(500)))
      .addSubcommand(subcommand =>
        subcommand.setName('auxiliary').setDescription('Promote an Auxiliary Department rank.')
          .addUserOption(option =>
            option.setName('member').setDescription('Member receiving the promotion').setRequired(true))
          .addStringOption(option =>
            option.setName('department').setDescription('Auxiliary Department').setRequired(true)
              .addChoices(
                { name: 'Techmarines', value: 'techmarines' },
                { name: 'Chaplains', value: 'chaplains' },
                { name: 'Stormseers', value: 'stormseers' },
                { name: 'Emchis', value: 'emchis' }
              ))
          .addStringOption(option =>
            option.setName('rank').setDescription('Target Auxiliary rank').setRequired(true)
              .addChoices(
                { name: 'Master of the Forge', value: 'master_of_the_forge' },
                { name: 'Forge Lord', value: 'forge_lord' },
                { name: 'Senior Techmarine', value: 'senior_techmarine' },
                { name: 'Techmarine', value: 'techmarine' },
                { name: 'Tech Aspirant', value: 'tech_aspirant' },
                { name: 'Voice of the Storm', value: 'voice_of_the_storm' },
                { name: 'Reclusiarch', value: 'reclusiarch' },
                { name: 'Senior Chaplain', value: 'senior_chaplain' },
                { name: 'Chaplain', value: 'chaplain' },
                { name: 'Judiciar', value: 'judiciar' },
                { name: 'Master of Lore', value: 'master_of_lore' },
                { name: 'High Stormseer', value: 'high_stormseer' },
                { name: 'Senior Stormseer', value: 'senior_stormseer' },
                { name: 'Stormseer', value: 'stormseer' },
                { name: 'Storm Aspirant', value: 'storm_aspirant' },
                { name: 'Chief Emchi', value: 'chief_emchi' },
                { name: 'Senior Emchi', value: 'senior_emchi' },
                { name: 'Emchi', value: 'emchi' },
                { name: 'Emchi Aspirant', value: 'emchi_aspirant' }
              ))
          .addStringOption(option =>
            option.setName('reason').setDescription('Optional promotion record note').setRequired(false).setMaxLength(500))),
    new SlashCommandBuilder()
      .setName('neophyte-trials-panel')
      .setDescription('Publish the Neophyte Trials panel.'),
    new SlashCommandBuilder()
      .setName('advanced-trials-panel')
      .setDescription('Publish the Advanced Trials panel.'),
    new SlashCommandBuilder()
      .setName('orduhistory')
      .setDescription('View a Chapter member’s OrduHistory profile.')
      .addUserOption(option =>
        option.setName('member').setDescription('Member (defaults to yourself)').setRequired(false)),
    new SlashCommandBuilder()
      .setName('honor')
      .setDescription('Manage the Chapter Honor system.')
      .addSubcommand(subcommand =>
        subcommand.setName('give').setDescription('Award an Honor to a member.')
          .addUserOption(option =>
            option.setName('member').setDescription('Honor recipient').setRequired(true))
          .addStringOption(option =>
            option.setName('honor').setDescription('Honor slot').setRequired(true)
              .addChoices(...Array.from({ length: 10 }, (_, index) => ({
                name: `Honor Slot ${index + 1}`,
                value: `honor_${index + 1}`
              })))))
      .addSubcommand(subcommand =>
        subcommand.setName('remove').setDescription('Revoke the most recent active Honor award.')
          .addUserOption(option =>
            option.setName('member').setDescription('Honor recipient').setRequired(true))
          .addStringOption(option =>
            option.setName('honor').setDescription('Honor slot').setRequired(true)
              .addChoices(...Array.from({ length: 10 }, (_, index) => ({
                name: `Honor Slot ${index + 1}`,
                value: `honor_${index + 1}`
              })))))
      .addSubcommand(subcommand =>
        subcommand.setName('list').setDescription('List active Honor awards.'))
      .addSubcommand(subcommand =>
        subcommand.setName('history').setDescription('View a member’s Honor history.')
          .addUserOption(option =>
            option.setName('member').setDescription('Member (defaults to yourself)').setRequired(false)))
      .addSubcommand(subcommand =>
        subcommand.setName('rename').setDescription('Rename an Honor slot.')
          .addStringOption(option =>
            option.setName('honor').setDescription('Honor slot').setRequired(true)
              .addChoices(...Array.from({ length: 10 }, (_, index) => ({
                name: `Honor Slot ${index + 1}`,
                value: `honor_${index + 1}`
              }))))
          .addStringOption(option =>
            option.setName('name').setDescription('New Honor display name').setRequired(true).setMaxLength(100)))
      .addSubcommand(subcommand =>
        subcommand.setName('layout').setDescription('Change the Honor display layout.')
          .addStringOption(option =>
            option.setName('mode').setDescription('Honor layout mode').setRequired(true)
              .addChoices(
                { name: 'Fixed', value: 'fixed' },
                { name: 'Sequential', value: 'sequential' }
              ))),
    new SlashCommandBuilder()
      .setName('hunt-reward')
      .setDescription('Resolve a Hunt reward role discrepancy (High Officer+).')
      .addSubcommand(subcommand =>
        subcommand.setName('resolve').setDescription('Grant or remove a reward role after manual review.')
          .addIntegerOption(option =>
            option.setName('submission_id').setDescription('Hunt submission ID').setRequired(true).setMinValue(1))
          .addUserOption(option =>
            option.setName('member').setDescription('Affected Hunt completer').setRequired(true))
          .addRoleOption(option =>
            option.setName('role').setDescription('Hunt reward role').setRequired(true))
          .addStringOption(option =>
            option.setName('action').setDescription('Authorized correction').setRequired(true)
              .addChoices(
                { name: 'Grant / Confirm Role', value: 'grant' },
                { name: 'Remove Role', value: 'remove' }
              ))
          .addStringOption(option =>
            option.setName('reason').setDescription('Reason for the correction').setRequired(true).setMaxLength(500))),
    new SlashCommandBuilder()
      .setName('double-aarpoints')
      .setDescription('Start or stop the Double AAR Points event.')
      .addSubcommand(subcommand =>
        subcommand.setName('start').setDescription('Activate Double AAR Points.')
          .addIntegerOption(option =>
            option.setName('duration_hours')
              .setDescription('Event duration in whole hours')
              .setRequired(true)
              .setMinValue(1)
              .setMaxValue(8760)))
      .addSubcommand(subcommand =>
        subcommand.setName('stop').setDescription('End the active Double AAR Points event immediately.')),
    new SlashCommandBuilder()
      .setName('auditlog')
      .setDescription('View and manage the protected Chapter audit log.')
      .addSubcommand(subcommand =>
        subcommand.setName('view').setDescription('Download the complete audit history.'))
      .addSubcommand(subcommand =>
        subcommand.setName('cleanup').setDescription('Preview and clean records older than 30 days.'))
  ];
  return commands.map(command => command.toJSON());
}

async function deployCommands() {
  const config = loadConfig();
  const commands = buildCommands();
  const rest = new REST({ version: '10' }).setToken(config.discord.token);
  await rest.put(
    Routes.applicationGuildCommands(config.discord.clientId, config.discord.guildId),
    { body: commands }
  );

  console.log(`Deployed ${commands.length} Zarts command(s) to the configured server.`);
}

if (require.main === module) {
  deployCommands().catch(error => {
    console.error('Could not deploy Zarts commands:', error);
    process.exitCode = 1;
  });
}

module.exports = { buildCommands, deployCommands };
