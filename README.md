# Zarts

White Scars Chapter Discord bot for After Action Reports, AAR Points, Hunts, Trials, rank progression, Honors, OrduHistory, leaderboard and audit management.

## Repository workflow

- Working branch: testing
- Release target: main (GitHub branch protection is not enabled yet; do not push directly to main).
- Do not put production tokens, database credentials or private server configuration in Git.

## Requirements

- Node.js 22 or newer
- A Discord application and bot
- A dedicated Turso/libSQL database for Zarts
- Discord privileged Server Members Intent enabled for the bot

## Local setup

1. Clone the repository and switch to testing.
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
| All six `/honor` commands | High Officer and above |
| /hunt-reward resolve | High Officer and above |
| /auditlog view, /auditlog cleanup | Administrator, Great Khan |

The /help output is filtered through the same permission policy used by command handlers.

## Feature notes

- AAR scoring follows the approved White Scars table: Operations Substantial 1, Ruthless 2, Lethal 3, Absolute 4; Stratagems Substantial 4 and Absolute 5; Siege Substantial 3 and Absolute 4 per completed five-wave group; PVP Victory 3 and Defeat 1. Gene Seed adds 1, each Armoury Data adds 0.5, and a squad of more than one participant adds 1 Brotherhood bonus. Double AAR doubles base and resource bonuses, not the Brotherhood bonus; it applies to Hunts but not Trials.
- AAR submissions use the Zarts modal workflow and Components V2 review cards with the original evidence gallery in the report. Reviewers use ✅/❌ reactions; the same report card is updated with the final decision, scoring breakdown and each participant's old and new AAR Points totals. Review authority includes server Administrators, configured Administrators, NCOs, High Officers and Great Khans.
- Neophyte Trials use one panel button and a four-field form: Trial Completers, Trial Selection, Brotherhood Members and Upload Evidence. Their review uses the same Zarts Components V2 report-card/evidence-gallery layout and reaction-based approval; the original card is updated with progression and reward results. One or two Trial Completers must be separate from one or two Brotherhood Members; at least one Brotherhood Member must hold NCO or High Officer. Completers receive progression, not points. Each Brotherhood Member receives 2 Saga Points if they no longer hold the Neophyte role when the submission is approved; otherwise they receive zero. The submitter may approve their own Neophyte submission; other selected participants cannot approve it. Three distinct approved completions trigger graduation and the required Discord role changes.
- The Advanced Trials panel contains four categories: Veteran, Bladeguard Veteran, Sternguard Veteran and Officer Trials. Selecting Officer Trials opens the Sergeant, Veteran Sergeant, Lieutenant and Khan selections within the same panel workflow. Advanced and Officer Trials use eligibility checks, separate approval progress, pending-completion claims to prevent duplicate credit, and applicant-only Trial AAR Points. Great Khan may bypass rank/points entry eligibility; Administrators can manage the panels but must still meet entry requirements. Evidence, incapacitation, review and promotion requirements are never bypassed. Bladeguard Veteran and Sternguard Veteran forms do not collect damage totals. Trial review authority is category-specific: Neophyte Trials use High Officer, Administrator and Great Khan; Battle Line Trials use NCO and High Officer; Bladeguard/Sternguard Trials use Great Khan, Administrator and the designated Spearpoint Officer. Review receipts show the applicant's old and new AAR Points totals.
- Officer and auxiliary department ranks are stored separately from the main Chapter rank. Battle-Brother promotion is officer-issued after Scout rank, 50 AAR Points and an approved Lethal/Absolute Operations report; it is not automatic. Proven Warrior progression remains automatic at its approved threshold.
- `/promotion main` and `/promotion officer` require the officer to select a permitted Brotherhood for the target rank. `/promotion auxiliary` requires the officer to manually select the department's one approved affiliation. The selected affiliation role is granted alongside the rank role.
- Promotion decrees are sent to the configured promotion channel and signed with the issuing officer's highest Chapter hierarchy rank. The exact approved promotion text is loaded from `PROMOTION_DECREE_TEMPLATE`; the bot does not invent replacement wording.
- Seven White Scars Hunts are configured with their approved reward roles and existing game-mode submission fields. Hunt 1 and Hunt 2 describe combined ranged/melee damage targets without adding damage fields or hidden damage validation. Hunt 3, The Last Rider, is a true Solo Absolute Operation limited to Decapitation, Vortex, Reclamation and Exfiltration; its form has no Brotherhood Member selector. Hunt 4 uses the Absolute Stratagems form. Hunt 5 uses the PVP form and excludes Helbrute Onslaught; its 30-kill target remains a challenge description, not an extra form field. Hunt 6 uses Substantial Siege and Hunt 7 uses Absolute Siege.
- Hunt reviews use the same Components V2 evidence-gallery report card and reaction-based decision flow, with the original card updated after review. Hunt duplicate detection flags suspicious submissions for manual review. It does not declare fraud automatically. Each participant receives AAR Points and resource credit only once per challenge, and each completer can claim a challenge reward role only once.
- All selected Hunt squad members are recorded as challenge completers. Hunt reward discrepancies can be resolved only by High Officer and above. NCOs and Auxiliary Officers can investigate but cannot authorize role removal.
- On first startup, existing members' main, Officer and Auxiliary progression is initialized from their configured Discord roles. Later restarts do not overwrite stored progression. New and returning members start as Neophytes; previous rank, Chapter authority, Officer, Brotherhood, Auxiliary and Hunt reward roles are cleared while the base White Scars role is retained. Member departure removes personal Chapter records in one database transaction. Reconnect reconciliation is scoped to the configured Chapter guild and serialized to prevent stale snapshots from restoring departed records.
- The weekly Top 10 leaderboard includes points from approved AAR reports only, earned during the period from Wednesday 12:00 WIB through the following Wednesday 11:59 WIB. SQL performs the aggregation; lifetime AAR Point balances remain separate. The existing leaderboard message is updated every Wednesday at 12:00 WIB.
- Scheduled work is persisted in Turso: hourly pending AAR escalation in the AAR Review channel, weekly Wednesday 12:00 WIB leaderboard refresh, and the monthly restricted audit cleanup reminder. The NCO Review channel receives Hunt duplicate-safety, reward-role discrepancy and Neophyte Trial role-discrepancy alerts.
- Audit cleanup is manual, requires confirmation, removes records older than 30 days and retains a protected cleanup record.

## Configuration still required

The .env.example file lists the required Discord and Turso values. Startup logs warnings for missing feature configuration without blocking development startup. The following server-specific channel/role values must be verified before live operation:

- AAR report, AAR review and leaderboard channels
- Hunt review channel
- Neophyte and Advanced Trial panel/review channels
- Dedicated restricted audit reminder channel (`AUDIT_REMINDER_CHANNEL_ID`) and its Administrator/Great Khan/bot-only permissions
- Main Chapter, Officer and auxiliary department role IDs
- Hunt reward roles are defined in the approved Hunt catalogue; verify that the corresponding Discord roles exist

The report, report overview, Hunt overview, leaderboard, promotion, NCO Review, Gathering of Khans and restricted audit reminder channel IDs currently have the previously confirmed defaults in the environment loader. The monthly audit reminder uses the dedicated restricted channel, not Gathering of Khans.

## Content and configuration status

- Hunt challenge catalogue: all seven approved challenge names, descriptions, game modes, scoring configurations and reward role IDs are defined.
- Neophyte graduation decree: the exact approved wording and Markdown layout are built in. It supports one or two graduates as `A & B`, includes the Windspeaker Brotherhood role mention, and is signed by the officer who approved the third/final Trial. Publication is nonce-protected and restart-idempotent.
- Promotion decree: the exact approved Scout-to-Battle-Brother wording is built in. It mentions only the Brotherhood selected by the promoting officer and records the signer's rank. Other rank changes are recorded without reusing this Battle-Brother-specific decree.
- Brotherhood/affiliation role IDs still missing: Spearpoint Brotherhood and the four auxiliary affiliation roles. Their menu options are defined, but the bot refuses to record a promotion until the selected role ID is configured.

## Validation and release gates

GitHub Actions runs syntax checks and automated tests on Node.js 22 for pushes to testing, development and main.

The optional `npm run test:turso-remote` command checks migrations, foreign keys, transaction rollback, AAR Points persistence and member-departure cleanup against a fresh, empty disposable Turso database. It requires `ZARTS_TEST_TURSO_DATABASE_URL`, `ZARTS_TEST_TURSO_AUTH_TOKEN` and `ZARTS_TEST_DATABASE_CONFIRMATION=DISPOSABLE`. It refuses to run if the test URL matches the configured production URL or if the target already contains tables. The script leaves the migrated schema in place, so create/reset a fresh disposable database before running it again. Never point it at production data.

Before production deployment, also validate against a disposable Turso database and a test Discord server:

- Remote migrations, foreign keys and transaction rollback
- Role hierarchy and each permission boundary
- AAR/Hunt evidence upload, review and exactly-once rewards
- Member departure, missed departure reconciliation and rejoin reset
- Trial eligibility, review authority, graduation roles and decree recovery
- Double AAR expiry and restart behaviour
- Scheduled job recovery and duplicate-notification prevention
- Audit export and restricted cleanup reminder visibility

Passing automated tests does not, by itself, mean the bot is ready for the live Chapter server.
