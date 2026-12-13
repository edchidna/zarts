# Zarts — White Scars Chapter Bot

Zarts is the White Scars Chapter Discord bot. It is developed independently from Servitor. The Servitor repository is a read-only reference for selected implementation patterns.

## Requirements

- Node.js 22 or newer.
- A Discord application and bot token.
- A dedicated Zarts Turso/libSQL database. Do not point Zarts at Servitor's database.
- A Discord test server for workflow validation.

## Local setup

1. Clone the repository and check out the `development` branch.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env`.
4. Fill in `DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID`, `TURSO_DATABASE_URL`, and `TURSO_AUTH_TOKEN`.
5. Confirm all channel and role IDs match the intended White Scars server. Known IDs are prefilled in the example; unknown IDs remain blank intentionally.
6. Run `npm run check:syntax`.
7. Run `npm test`.
8. Deploy guild slash commands with `npm run deploy`.
9. Start the bot with `npm start`.

Never commit `.env`, bot tokens, or Turso credentials.

## Implemented systems

- Regular AAR panel and submission workflows for Operations, Stratagems, Siege and PVP.
- AAR evidence upload, review, approval, rejection and AAR Points ledger.
- AAR Points manual add/deduct commands for NCO and above.
- Double AAR Points event with persistent activation and expiry.
- Neophyte, Advanced and Officer Trial submission/review workflows.
- Rank progression, promotion history and Discord role reconciliation.
- Honors and OrduHistory.
- Top-10 AAR Points leaderboard.
- Protected audit history, manual cleanup and restricted monthly reminder.
- Member departure deletion and one-time reconnect member reconciliation.
- Persistent scheduled work for AAR escalation, leaderboard refresh and audit reminders.

## Deliberately unconfigured content

The White Scars Hunt challenge catalogue and challenge reward roles remain empty until their approved content is supplied. The Hunt submission, review, duplicate-safety and reward-reconciliation foundations are kept separate from the old Servitor challenge catalogue.

The exact approved Neophyte graduation decree wording has not been inserted into the repository yet. The bot preserves graduation as pending until that approved copy is configured; it must not invent replacement wording.

Some Discord channel IDs are intentionally blank because they were not supplied. The bot will not silently guess those channels.

## Validation

GitHub Actions runs JavaScript syntax checks and the automated test suite on pushes to `development` and `main`, and pull requests targeting those branches.

Passing CI does not prove live Discord permissions, channel visibility, role hierarchy, evidence uploads or remote Turso behaviour. Those require controlled integration testing in a dedicated test server and disposable database before production deployment.
