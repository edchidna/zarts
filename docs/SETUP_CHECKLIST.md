# Zarts setup checklist

Working branch: `development`  
Repository: `edchidna/zarts`

This checklist uses the existing live Chapter Discord server for setup, but keeps testing isolated in a private, access-restricted category. Testing must use a separate test bot application and a disposable Turso database. Do not expose unfinished workflows to ordinary members or alter real members' progression.

## Account preparation — do this when account setup begins

Before creating the Render and Turso accounts, create a dedicated email address for Zarts. Recommended name: **zarts.bot@gmail.com** (first choice, subject to availability). Alternatives: `zarts.operations@gmail.com` or `zarts.chapter.bot@gmail.com`.

Do not use this address for Servitor. Keep Zarts and Servitor accounts, credentials, databases and deployments separate.

## Secrets — enter locally only

Populate a local, untracked `.env` file. Never commit or paste these values into GitHub, chat, screenshots or documentation:

- `DISCORD_TOKEN`
- `CLIENT_ID`
- `GUILD_ID`
- `TURSO_DATABASE_URL`
- `TURSO_AUTH_TOKEN` (required for remote Turso)

For the remote integration test, use a newly created, empty, disposable Turso database and set these separate variables locally:

- `ZARTS_TEST_TURSO_DATABASE_URL`
- `ZARTS_TEST_TURSO_AUTH_TOKEN`
- `ZARTS_TEST_DATABASE_CONFIRMATION=DISPOSABLE`

Never use the production database URL/token for the smoke test.

## Discord channel IDs still required

The following are blank in `.env.example` and required for complete test-server acceptance:

- `REVIEW_CHANNEL_ID` — AAR Review
- `HUNT_REVIEW_CHANNEL_ID` — Hunt Review
- `NEOPHYTE_TRIAL_PANEL_CHANNEL_ID`
- `NEOPHYTE_TRIAL_REVIEW_CHANNEL_ID`
- `ADVANCED_TRIAL_PANEL_CHANNEL_ID`
- `ADVANCED_TRIAL_REVIEW_CHANNEL_ID`

Other configured channel IDs already have defaults in `src/config/env.js`; verify them against the private test server before using them. In particular, do not assume a copied ID belongs to the test server.

## Discord role IDs still required

- `SPEARPOINT_BROTHERHOOD_ROLE_ID`
- Auxiliary affiliation roles:
  - `BROTHERHOOD_OF_THE_FORGE_ROLE_ID`
  - `RECLUSIAM_OF_THE_STORM_ROLE_ID`
  - `BROTHERHOOD_OF_THE_STORM_ROLE_ID`
  - `APOTHECARION_OF_THE_KHAN_ROLE_ID`
- Auxiliary department rank roles:
  - Techmarines: `MASTER_OF_THE_FORGE_ROLE_ID`, `FORGE_LORD_ROLE_ID`, `SENIOR_TECHMARINE_ROLE_ID`, `TECHMARINE_ROLE_ID`, `TECH_ASPIRANT_ROLE_ID`
  - Chaplains: `VOICE_OF_THE_STORM_ROLE_ID`, `RECLUSIARCH_ROLE_ID`, `SENIOR_CHAPLAIN_ROLE_ID`, `CHAPLAIN_ROLE_ID`, `JUDICIAR_ROLE_ID`
  - Stormseers: `MASTER_OF_LORE_ROLE_ID`, `HIGH_STORMSEER_ROLE_ID`, `SENIOR_STORMSEER_ROLE_ID`, `STORMSEER_ROLE_ID`, `STORM_ASPIRANT_ROLE_ID`
  - Emchis: `CHIEF_EMCHI_ROLE_ID`, `SENIOR_EMCHI_ROLE_ID`, `EMCHI_ROLE_ID`, `EMCHI_ASPIRANT_ROLE_ID`

The Hunt catalogue is intentionally empty until the user supplies and approves the White Scars challenge definitions and reward rules. Do not copy Servitor challenge content.

## Safe validation sequence

1. In the existing Chapter Discord server, create a private category such as `Zarts Test` and restrict it to you and the designated testers. Create test-only channels under it for AAR review, Hunt review, Neophyte Trial panel/review and Advanced Trial panel/review. Do not repurpose public production channels for testing.
2. Create a separate Zarts test Discord application/bot, enable the Server Members privileged intent, and invite it to the existing Chapter server with access limited to the private test category. Keep the production bot token separate.
3. Fill the test bot's application ID, live guild ID, private test channel IDs and the required role IDs into a separate local test `.env`.
3. Create a fresh, empty disposable Turso database for the remote smoke test. Keep it separate from any future production database.
4. Run locally:
   ```powershell
   npm run check:syntax
   npm test
   npm run test:turso-remote
   ```
5. Deploy the test bot's slash commands to the existing Chapter guild, then start the test bot against the disposable test database. Ensure its channel permissions keep all test output inside the private category.
6. Exercise AAR, Hunt framework (after approved challenges exist), Trials, promotion, permissions, member departure/rejoin, scheduler recovery and audit controls using test accounts only. Do not run destructive departure/rejoin tests against real members.
7. Only after test acceptance should production account setup and deployment be considered.

## Render and Turso deployment stage

Pause before creating either account and remind the user to create the dedicated Zarts email address first. Use it for both services if appropriate, enable strong unique passwords and two-factor authentication, and store recovery details securely.

No production database or Render service should be created during the test-environment stage. The test bot may be present in the live Discord server, but it must remain isolated from public channels and real member workflows.
