'use strict';

const {
  Client,
  Events,
  GatewayIntentBits,
  Partials
} = require('discord.js');

const { loadConfig } = require('./config/env');
const database = require('./database/client');
const { runMigrations } = require('./database/migrations');
const { registerMemberLifecycle } = require('./discord/events/member-lifecycle');

let client;
let shuttingDown = false;
let shutdownPromise = null;

async function start() {
  const config = loadConfig();

  // Database readiness is required before the bot can accept Discord events.
  await database.initializeDatabase(config.database);
  await runMigrations();

  client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessageReactions
    ],
    partials: [
      Partials.Message,
      Partials.Reaction,
      Partials.User
    ]
  });

  registerMemberLifecycle(client);

  client.once(Events.ClientReady, readyClient => {
    console.log(`Zarts is online as ${readyClient.user.tag}.`);
  });

  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === 'ping') {
      await interaction.reply({
        content: 'Zarts is online.',
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === 'help') {
      await interaction.reply({
        content: 'Zarts systems are being prepared. Command access will be documented here as features are released.',
        ephemeral: true
      });
    }
  });

  client.on(Events.Error, error => {
    console.error('[Discord client error]', error);
  });

  await client.login(config.discord.token);
}

async function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise;
  shuttingDown = true;

  shutdownPromise = (async () => {
    console.log(`Received ${signal}; shutting down Zarts.`);
    if (client) {
      client.destroy();
      client = null;
    }
    await database.closeDatabase();
  })();

  return shutdownPromise;
}

process.once('SIGINT', () => {
  shutdown('SIGINT').then(() => process.exit(0)).catch(error => {
    console.error('Shutdown failed:', error);
    process.exit(1);
  });
});

process.once('SIGTERM', () => {
  shutdown('SIGTERM').then(() => process.exit(0)).catch(error => {
    console.error('Shutdown failed:', error);
    process.exit(1);
  });
});

start().catch(async error => {
  console.error('Zarts startup failed:', error);
  if (!shuttingDown) {
    try {
      await database.closeDatabase();
    } catch (closeError) {
      console.error('Database shutdown after startup failure failed:', closeError);
    }
  }
  process.exitCode = 1;
});
