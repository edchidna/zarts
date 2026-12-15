'use strict';

require('dotenv').config();

const { APPROVED_GRADUATION_DECREE_TEMPLATE } = require('../features/neophyte-trials/decree-template');
const { APPROVED_PROMOTION_DECREE_TEMPLATE } = require('../features/promotions/decree-template');
const { HUNT_CHALLENGES } = require('../features/hunts/catalogue');

const REQUIRED_VARIABLES = [
  'DISCORD_TOKEN',
  'CLIENT_ID',
  'GUILD_ID',
  'TURSO_DATABASE_URL'
];

function readOptionalId(name) {
  const value = process.env[name]?.trim();
  return value || null;
}

function loadDatabaseConfig() {
  const databaseUrl = process.env.TURSO_DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('TURSO_DATABASE_URL is required.');
  }

  const isLocalFile = databaseUrl.startsWith('file:');
  const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || null;
  if (!isLocalFile && !authToken) {
    throw new Error('TURSO_AUTH_TOKEN is required for a remote Turso database.');
  }

  return Object.freeze({ url: databaseUrl, authToken });
}

function loadConfig() {
  const testMode = process.env.ZARTS_TEST_MODE?.trim().toLowerCase() === 'true';
  const missing = REQUIRED_VARIABLES.filter(name => {
    const value = process.env[name];
    return typeof value !== 'string' || value.trim() === '';
  });

  if (missing.length > 0) {
    throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  }

  const invalidDiscordIds = ['CLIENT_ID', 'GUILD_ID'].filter(name =>
    !/^\d{17,20}$/.test(process.env[name].trim())
  );
  if (invalidDiscordIds.length > 0) {
    throw new Error(
      `Discord ID environment variable(s) must contain a numeric Discord snowflake: ${invalidDiscordIds.join(', ')}`
    );
  }

  const database = loadDatabaseConfig();
  const huntRewardRoles = Object.freeze(Object.fromEntries(
    HUNT_CHALLENGES
      .filter(challenge => challenge.rewardRoleEnv || challenge.rewardRoleId)
      .map(challenge => [
        challenge.key,
        challenge.rewardRoleEnv
          ? readOptionalId(challenge.rewardRoleEnv)
          : challenge.rewardRoleId
      ])
  ));

  return Object.freeze({
    discord: Object.freeze({
      token: process.env.DISCORD_TOKEN.trim(),
      clientId: process.env.CLIENT_ID.trim(),
      guildId: process.env.GUILD_ID.trim()
    }),
    database,
    testMode,
    channels: Object.freeze({
      report: testMode ? readOptionalId('TEST_REPORT_CHANNEL_ID') : (readOptionalId('REPORT_CHANNEL_ID') || '1579904113100202105'),
      reportOverview: testMode ? readOptionalId('TEST_REPORT_OVERVIEW_CHANNEL_ID') : (readOptionalId('REPORT_OVERVIEW_CHANNEL_ID') || '1579904228086915182'),
      aarReview: testMode ? readOptionalId('TEST_REPORT_OVERVIEW_CHANNEL_ID') : (readOptionalId('REPORT_OVERVIEW_CHANNEL_ID') || '1579904228086915182'),
      leaderboard: testMode ? readOptionalId('TEST_LEADERBOARD_CHANNEL_ID') : (readOptionalId('LEADERBOARD_CHANNEL_ID') || '1579913126353309837'),
      huntReview: testMode ? readOptionalId('TEST_HUNT_REVIEW_CHANNEL_ID') : readOptionalId('HUNT_REVIEW_CHANNEL_ID'),
      huntOverview: testMode ? readOptionalId('TEST_HUNT_OVERVIEW_CHANNEL_ID') : (readOptionalId('HUNT_OVERVIEW_CHANNEL_ID') || '1579904468990955580'),
      ncoReview: testMode ? readOptionalId('TEST_NCO_REVIEW_CHANNEL_ID') : (readOptionalId('NCO_REVIEW_CHANNEL_ID') || '1581296602000261220'),
      neophyteTrialPanel: testMode ? readOptionalId('TEST_NEOPHYTE_TRIAL_PANEL_CHANNEL_ID') : readOptionalId('NEOPHYTE_TRIAL_PANEL_CHANNEL_ID'),
      neophyteTrialReview: testMode ? readOptionalId('TEST_NEOPHYTE_TRIAL_REVIEW_CHANNEL_ID') : readOptionalId('NEOPHYTE_TRIAL_REVIEW_CHANNEL_ID'),
      advancedTrialPanel: testMode ? readOptionalId('TEST_ADVANCED_TRIAL_PANEL_CHANNEL_ID') : readOptionalId('ADVANCED_TRIAL_PANEL_CHANNEL_ID'),
      advancedTrialReview: testMode ? readOptionalId('TEST_ADVANCED_TRIAL_REVIEW_CHANNEL_ID') : readOptionalId('ADVANCED_TRIAL_REVIEW_CHANNEL_ID'),
      gatheringOfKhans: testMode ? readOptionalId('TEST_GATHERING_OF_KHANS_CHANNEL_ID') : (readOptionalId('GATHERING_OF_KHANS_CHANNEL_ID') || '1579891035788808344'),
      promotion: testMode ? readOptionalId('TEST_PROMOTION_CHANNEL_ID') : (readOptionalId('PROMOTION_CHANNEL_ID') || '1580023411583754280')
    }),
    roles: Object.freeze({
      greatKhan: readOptionalId('GREAT_KHAN_ROLE_ID') || '1579797251847487619',
      administrator: readOptionalId('ADMINISTRATOR_ROLE_ID') || '1579909836118827219',
      highOfficer: readOptionalId('HIGH_OFFICER_ROLE_ID') || '1579804213670707282',
      auxiliaryOfficer: readOptionalId('AUXILIARY_OFFICER_ROLE_ID') || '1580236337460551731',
      nco: readOptionalId('NCO_ROLE_ID') || '1579804393467809873',
    }),
    rankRoles: Object.freeze({
      neophyte: readOptionalId('NEOPHYTE_ROLE_ID') || '1579876746235355278',
      scout: readOptionalId('SCOUT_ROLE_ID') || '1579876846995112080',
      battleBrother: readOptionalId('BATTLE_BROTHER_ROLE_ID') || '1579800789453635614',
      provenWarrior: readOptionalId('PROVEN_WARRIOR_ROLE_ID') || '1580594962758631495',
      veteran: readOptionalId('VETERAN_ROLE_ID') || '1579800897339269180',
      bladeguardVeteran: readOptionalId('BLADEGUARD_VETERAN_ROLE_ID') || '1580595769914957824',
      sternguardVeteran: readOptionalId('STERNGUARD_VETERAN_ROLE_ID') || '1580595850986397777',
      whiteScars: readOptionalId('WHITE_SCARS_ROLE_ID') || '1579799438954725477',
      windspeaker: readOptionalId('WINDSPEAKER_BROTHERHOOD_ROLE_ID') || '1579874768352575740',
      officerSergeant: readOptionalId('SERGEANT_ROLE_ID') || '1579801240748167280',
      officerVeteranSergeant: readOptionalId('VETERAN_SERGEANT_ROLE_ID') || '1580460369519054949',
      officerLieutenant: readOptionalId('LIEUTENANT_ROLE_ID') || '1579801129544585277',
      officerKhan: readOptionalId('KHAN_ROLE_ID') || '1579801033138241626'
    }),
    huntRewardRoles,
    brotherhoodRoles: Object.freeze({
      firefist: readOptionalId('FIREFIST_BROTHERHOOD_ROLE_ID') || '1579874076745273535',
      eagle: readOptionalId('EAGLE_BROTHERHOOD_ROLE_ID') || '1580228956467236935',
      windspeaker: readOptionalId('WINDSPEAKER_BROTHERHOOD_ROLE_ID') || '1579874768352575740',
      spearpoint: readOptionalId('SPEARPOINT_BROTHERHOOD_ROLE_ID')
    }),
    auxiliaryAffiliationRoles: Object.freeze({
      techmarines: readOptionalId('BROTHERHOOD_OF_THE_FORGE_ROLE_ID') || '1580238155926478981',
      chaplains: readOptionalId('RECLUSIAM_OF_THE_STORM_ROLE_ID') || '1580238300537684129',
      stormseers: readOptionalId('BROTHERHOOD_OF_THE_STORM_ROLE_ID') || '1580238615924183070',
      emchis: readOptionalId('APOTHECARION_OF_THE_KHAN_ROLE_ID') || '1580238773860704256'
    }),
    auxiliaryRoles: Object.freeze({
      techmarines: Object.freeze({
        masterOfTheForge: readOptionalId('MASTER_OF_THE_FORGE_ROLE_ID') || '1580239178405515408',
        forgeLord: readOptionalId('FORGE_LORD_ROLE_ID') || '1580239240988467412',
        seniorTechmarine: readOptionalId('SENIOR_TECHMARINE_ROLE_ID') || '1580239299725762671',
        techmarine: readOptionalId('TECHMARINE_ROLE_ID') || '1580239376615477248',
        techAspirant: readOptionalId('TECH_ASPIRANT_ROLE_ID') || '1580239445200736367'
      }),
      chaplains: Object.freeze({
        voiceOfTheStorm: readOptionalId('VOICE_OF_THE_STORM_ROLE_ID') || '1580240807812927648',
        reclusiarch: readOptionalId('RECLUSIARCH_ROLE_ID') || '1580240906055852063',
        seniorChaplain: readOptionalId('SENIOR_CHAPLAIN_ROLE_ID') || '1580241056195420322',
        chaplain: readOptionalId('CHAPLAIN_ROLE_ID') || '1580241200936652861',
        judiciar: readOptionalId('JUDICIAR_ROLE_ID') || '1580241255982698596'
      }),
      stormseers: Object.freeze({
        masterOfLore: readOptionalId('MASTER_OF_LORE_ROLE_ID') || '1580240005639569468',
        highStormseer: readOptionalId('HIGH_STORMSEER_ROLE_ID') || '1580240068084502608',
        seniorStormseer: readOptionalId('SENIOR_STORMSEER_ROLE_ID') || '1580240155766423593',
        stormseer: readOptionalId('STORMSEER_ROLE_ID') || '1580240241615315036',
        stormAspirant: readOptionalId('STORM_ASPIRANT_ROLE_ID') || '1580240292135833630'
      }),
      emchis: Object.freeze({
        chiefEmchi: readOptionalId('CHIEF_EMCHI_ROLE_ID') || '1580241831583682590',
        seniorEmchi: readOptionalId('SENIOR_EMCHI_ROLE_ID') || '1580241889699962940',
        emchi: readOptionalId('EMCHI_ROLE_ID') || '1580242009816305725',
        emchiAspirant: readOptionalId('EMCHI_ASPIRANT_ROLE_ID') || '1580242064476479579'
      })
    }),
    graduationDecreeTemplate: process.env.NEOPHYTE_GRADUATION_DECREE_TEMPLATE?.trim() || APPROVED_GRADUATION_DECREE_TEMPLATE,
    promotionDecreeTemplate: process.env.PROMOTION_DECREE_TEMPLATE?.trim() || APPROVED_PROMOTION_DECREE_TEMPLATE,
    authorizedUsers: Object.freeze({
      spearpointOfficer: readOptionalId('SPEARPOINT_OFFICER_USER_ID') || (testMode ? null : '1581332000965656616'),
      doubleAar: readOptionalId('DOUBLE_AAR_AUTHORIZED_USER_ID') || (testMode ? null : '560078464368115714'),
      advancedTrialTester: readOptionalId('ADVANCED_TRIAL_TESTER_USER_ID') || '560078464368115714'
    })
  });
}

module.exports = { loadConfig, loadDatabaseConfig };
