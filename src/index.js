'use strict';

const { registerInteractionHandler } = require('./discord/interaction-router');

const {
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  MessageFlags
} = require('discord.js');

const keep_alive = require('./keep_alive.js');

const { loadConfig } = require('./config/env');
const { logConfigurationWarnings } = require('./config/validate');
const database = require('./database/client');
const { runMigrations } = require('./database/migrations');
const { registerMemberLifecycle } = require('./discord/events/member-lifecycle');
const { registerAuxiliaryRoleSync } = require('./discord/events/auxiliary-role-sync');
const { createPermissionPolicy } = require('./permissions/policies');
const { isCommandAllowed } = require('./permissions/command-permissions');
const { denyInteraction } = require('./permissions/denial');
const { registerAarInteractions } = require('./features/aar/discord');
const { registerAarReview } = require('./discord/events/aar-review');
const { registerHuntReview } = require('./discord/events/hunt-review');
const { registerHuntInteractions } = require('./features/hunts/discord');
const { registerHuntRewardResolution } = require('./features/hunts/resolve');
const { registerRankRoleSync } = require('./features/ranks/role-sync');
const { registerTrialReview } = require('./discord/events/trial-review');
const { registerTrialInteractions } = require('./features/trials/discord');
const { registerGraduationDecreeRecovery } = require('./features/neophyte-trials/decree');
const { registerPromotionCommands } = require('./features/promotions/discord');
const { registerPromotionDecreeRecovery } = require('./features/promotions/decree');
const { registerAarPointCommands } = require('./features/points/discord');
const { registerAuditCommands } = require('./features/audit/discord');
const { registerDoubleAarCommands } = require('./features/double-aar/discord');
const { registerHonorCommands } = require('./features/honors/discord');
const { registerOrduHistoryCommand } = require('./features/orduhistory/discord');
const { createScheduler } = require('./jobs/scheduler');
const { setSchedulerWakeup } = require('./jobs/scheduler-wakeup');
const { buildHelpEmbed } = require('./features/help/discord');

let client;
let scheduler = null;
let shuttingDown = false;
let shutdownPromise = null;

async function start() {
  const config = loadConfig();
  logConfigurationWarnings(config);
  const permissionPolicy = createPermissionPolicy(config);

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

  scheduler = createScheduler(client, config);
  setSchedulerWakeup(scheduler.wake);

  if (!config.testMode) registerMemberLifecycle(client, config);
  if (!config.testMode) registerAuxiliaryRoleSync(client, config);
  registerAarInteractions(client, config, permissionPolicy);
  registerAarReview(client, { config, permissionPolicy });
  registerHuntReview(client, { config, permissionPolicy });
  registerHuntInteractions(client, config);
  registerHuntRewardResolution(client, permissionPolicy);
  if (!config.testMode) registerRankRoleSync(client, config);
  registerTrialReview(client, { config, permissionPolicy });
  registerTrialInteractions(client, config, permissionPolicy);
  if (!config.testMode) registerGraduationDecreeRecovery(client, config);
  registerPromotionCommands(client, config, permissionPolicy);
  if (!config.testMode) registerPromotionDecreeRecovery(client, config);
  registerAarPointCommands(client, config, permissionPolicy);
  registerAuditCommands(client, permissionPolicy);
  registerDoubleAarCommands(client, permissionPolicy);
  registerHonorCommands(client, permissionPolicy);
  registerOrduHistoryCommand(client, config);

  client.once(Events.ClientReady, readyClient => {
    console.log(`Zarts is online as ${readyClient.user.tag}.`);
  });

  registerInteractionHandler(client, async interaction => {
    if (!interaction.isChatInputCommand()) return;
    if (['aar-panel', 'aarpoint', 'promotion', 'auditlog', 'double-aarpoints', 'honor', 'neophyte-trials-panel', 'advanced-trials-panel', 'hunt-reward'].includes(interaction.commandName)) return;

    if (!isCommandAllowed(interaction, permissionPolicy)) {
      await denyInteraction(interaction);
      return;
    }

    if (interaction.commandName === 'ping') {
      await interaction.reply({
        content: 'Zarts is online.',
        flags: MessageFlags.Ephemeral
      });
      return;
    }

    if (interaction.commandName === 'help') {
      await interaction.reply({
        embeds: [buildHelpEmbed(interaction.member, permissionPolicy)],
        flags: MessageFlags.Ephemeral
      });
      return;
    }

  });

  client.on(Events.Error, error => {
    console.error('[Discord client error]', error);
  });

  await client.login(config.discord.token);
  if (!config.testMode) {
    if (!client.isReady()) {
      await new Promise(resolve => client.once(Events.ClientReady, resolve));
    }
    const reconciliation = await client.waitForMemberReconciliation(config.discord.guildId);
    if (reconciliation.status !== 'complete') {
      console.warn(
        'Scheduled jobs are starting after member reconciliation status: ' +
        reconciliation.status + '. Jobs requiring a complete member list will retry safely.'
      );
    }
    scheduler.start();
  } else {
    console.warn('[Zarts test mode] Member reconciliation, role recovery, decree recovery and scheduled jobs are disabled.');
  }
}

async function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise;
  shuttingDown = true;

  shutdownPromise = (async () => {
    console.log(`Received ${signal}; shutting down Zarts.`);
    scheduler?.stop();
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
