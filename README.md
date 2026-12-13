# Zarts

White Scars Chapter Discord bot for After Action Reports, AAR Points, Hunts, Trials, rank progression, Honors, OrduHistory, leaderboard and audit management.

## Repository workflow

- Working branch: development
- Protected reference: main
- Servitor is a read-only implementation reference; Zarts uses its own codebase and a separate Turso database.
- Do not put production tokens, database credentials or private server configuration in Git.

## Requirements

- Node.js 22 or newer
- A Discord application and bot
- A dedicated Turso/libSQL database for Zarts
- Discord privileged Server Members Intent enabled for the bot

## Local setup

1. Clone the repository and switch to development.
2. Install dependencies:

   ```powershell
   npm install
   ```

3. Copy .env.example to .env.
4. Fill in the Discord token, application ID, server ID, dedicated Turso URL/token, and the channel/role IDs for the Zarts server.
5. Validate the code and tests:

   ```powershell
   npm run check:syntax
   npm test
   ```

6. Deploy guild slash commands:

   ```powershell
   npm run deploy
   ```

7. Start the bot:

   ```powershell
   npm start
   ```

Do not run deployment or startup against the live Chapter server until the test server, database and permission configuration have been checked.

## Implemented command groups

| Command | Access |
|---|---|
| /ping, /help | Everyone |
| /orduhistory [member] | Everyone |
| /aar-panel | Administrator, Great Khan |
| /aarpoint add, /aarpoint deduct | NCO and above |
| /promotion main, /promotion officer, /promotion auxiliary | NCO and above |
| /neophyte-trials-panel, /advanced-trials-panel | Administrator, Great Khan |
| /double-aarpoints start, /double-aarpoints stop | Great Khan or specifically authorized user |
| /honor give, remove, list, history | High Officer and above |
| /honor rename, /honor layout | Administrator, Great Khan |
| /hunt-reward resolve | High Officer and above |
| /auditlog view, /auditlog cleanup | Administrator, Great Khan |

The /help output is filtered through the same permission policy used by command handlers.

## Feature notes

- AAR submissions use modal forms, evidence archiving, reaction-based review and an append-only AAR Points ledger. Approval receipts show each participant's old and new AAR Points totals.
- Neophyte Trials track three distinct approved completions. Graduation updates the member's rank and queues the required Discord role changes.
- Advanced and Officer Trials use eligibility checks, separate approval progress, pending-completion claims to prevent duplicate credit, and applicant-only Trial AAR Points. Review receipts show the applicant's old and new AAR Points totals. Great Khan and Administrator can bypass only the rank/points eligibility gate for testing; the trial evidence, review and promotion rules remain in force.
- Officer and auxiliary department ranks are stored separately from the main Chapter rank. Battle-Brother promotion is officer-issued after Scout rank, 50 AAR Points and an approved Lethal/Absolute Operations report; it is not automatic. Proven Warrior progression remains automatic at its approved threshold.
- `/promotion main` and `/promotion officer` require the officer to select a permitted Brotherhood for the target rank. `/promotion auxiliary` requires the officer to manually select the department's one approved affiliation. The selected affiliation role is granted alongside the rank role.
- Promotion decrees are sent to the configured promotion channel and signed with the issuing officer's highest Chapter hierarchy rank. The exact approved promotion text is loaded from `PROMOTION_DECREE_TEMPLATE`; the bot does not invent replacement wording.
- Hunt submission mechanics are configurable. The challenge catalogue is intentionally empty until challenge names, requirements, scoring, completer rules and reward roles are approved.
- Hunt duplicate detection flags suspicious submissions for manual review. It does not declare fraud automatically. Each participant receives AAR Points and resource credit only once per challenge, and each completer can claim a challenge reward role only once.
- Hunt reward discrepancies can be resolved only by High Officer and above. NCOs and Auxiliary Officers can investigate but cannot authorize role removal.
- On first startup, existing members' main, Officer and Auxiliary progression is initialized from their configured Discord roles. Later restarts do not overwrite stored progression. New and returning members start as Neophytes; previous rank, Chapter authority, Officer, Brotherhood, Auxiliary and Hunt reward roles are cleared while the base White Scars role is retained. Member departure removes personal Chapter records in one database transaction. Reconnect reconciliation is scoped to the configured Chapter guild and serialized to prevent stale snapshots from restoring departed records.
- Scheduled work is persisted in Turso: hourly pending AAR escalation in the AAR Review channel, weekly Wednesday 12:00 WIB leaderboard refresh, and the monthly restricted audit cleanup reminder. The NCO Review channel is reserved for Hunt duplicate-safety and reward-role discrepancy alerts.
- Audit cleanup is manual, requires confirmation, removes records older than 30 days and retains a protected cleanup record.

## Configuration still required

The .env.example file lists the required Discord and Turso values. Startup logs warnings for missing feature configuration without blocking development startup. The following server-specific channel/role values must be verified before live operation:

- AAR report, AAR review and leaderboard channels
- Hunt review channel
- Neophyte and Advanced Trial panel/review channels
- Gathering of Khans channel and its private-thread permissions
- Main Chapter, Officer and auxiliary department role IDs
- Hunt reward role IDs when challenge definitions are added

The report, report overview, Hunt overview, leaderboard, promotion, NCO Review and Gathering of Khans channel IDs currently have the previously confirmed defaults in the environment loader. Verify that those IDs still refer to the intended channels in the target server.

## Content and configuration status

- Hunt challenge catalogue: no challenge names, requirements, scoring or reward roles have been invented.
- Neophyte graduation decree: the exact approved wording and Markdown layout are built in. It supports one or two graduates as `A & B`, includes the Windspeaker Brotherhood role mention, and is signed by the officer who approved the third/final Trial. Publication is nonce-protected and restart-idempotent.
- Promotion decree: the exact approved Scout-to-Battle-Brother wording is built in. It mentions only the Brotherhood selected by the promoting officer and records the signer's rank. Other rank changes are recorded without reusing this Battle-Brother-specific decree.
- Brotherhood/affiliation role IDs still missing: Spearpoint Brotherhood and the four auxiliary affiliation roles. Their menu options are defined, but the bot refuses to record a promotion until the selected role ID is configured.

## Database backup and restore

- `npm run backup` creates a logical JSON backup under `backups/`. An optional output path can be supplied after `--`.
- `npm run restore -- <backup-file.json>` performs a dry run and reports the tables and row counts without changing the database.
- `npm run restore -- <backup-file.json> --apply` restores into a newly created, empty database. The backup contains the schema and migration history, so the restore tool recreates them before importing rows.
- Restore deliberately refuses any target that already contains user-defined tables. Do not use it to overwrite a live database.
- Restore commits data table by table. If a restore fails partway through, discard and recreate the target database before retrying. Run a foreign-key check and application validation before any cutover.
- Backup files contain Chapter records and must be stored securely. They are excluded from Git by `.gitignore`.

## Validation and release gates

GitHub Actions runs syntax checks and automated tests on Node.js 22 for pushes to development and main.

The optional `npm run test:turso-remote` command checks migrations, foreign keys, transaction rollback, AAR Points persistence and member-departure cleanup against a fresh, empty disposable Turso database. It requires `ZARTS_TEST_TURSO_DATABASE_URL`, `ZARTS_TEST_TURSO_AUTH_TOKEN` and `ZARTS_TEST_DATABASE_CONFIRMATION=DISPOSABLE`. It refuses to run if the test URL matches the configured production URL or if the target already contains tables. The script leaves the migrated schema in place, so create/reset a fresh disposable database before running it again. Never point it at production data.

Before production deployment, also validate against a disposable Turso database and a test Discord server:

- Remote migrations, foreign keys, transaction rollback and restore
- Role hierarchy and each permission boundary
- AAR/Hunt evidence upload, review and exactly-once rewards
- Member departure, missed departure reconciliation and rejoin reset
- Trial eligibility, review authority, graduation roles and decree recovery
- Double AAR expiry and restart behaviour
- Scheduled job recovery and duplicate-notification prevention
- Audit export and restricted cleanup reminder visibility

Passing automated tests does not, by itself, mean the bot is ready for the live Chapter server.
