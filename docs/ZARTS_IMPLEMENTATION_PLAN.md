# Zarts — Architecture and Implementation Plan

Status: implementation in progress — development branch  
Target repository: `edchidna/zarts`  
Working branch: `development`  
Reference source: `edchidna/Servitor`, branch `servitor-1-12-26-fixed`

## Current implementation checkpoint

The initial implementation is now present on `development`. On first startup, existing main, Officer and Auxiliary progression is imported from configured Discord roles; later restarts preserve database state, while new/rejoining members are reset to Neophyte. The repository contains the Discord entry point, centralized permission policy, async Turso client, versioned SQL migrations, feature repositories and handlers for AAR, Hunts, Neophyte/Advanced/Officer Trials, promotion, points, Honors, OrduHistory, leaderboard, Double AAR, audit, persistent jobs, and logical backup/restore.

Automated validation currently runs on Node.js 22 through GitHub Actions. The latest completed run at this checkpoint passed 64 tests, including local libSQL migrations, AAR approval, member departure/rejoin and rollback, shared squad progression, Hunt duplicate/reward protection, Trial progression, Honors, audit cleanup, restricted audit-reminder thread membership and backup/restore.

Still dependent on exact Chapter content or Discord configuration:
- Hunt challenge catalogue and each challenge's requirements/rewards.
- Remaining unconfigured Trial review/panel channel IDs and auxiliary affiliation/rank role IDs.

These are configuration/content gates, not reasons to invent replacements.

## 1. Project boundary

Zarts is a new White Scars Chapter Discord bot. The Servitor repository is a read-only reference for reusable implementation patterns. Zarts must not inherit Servitor's Chapter identity, terminology, old permissions, old challenge catalogue, or obsolete feature behaviour by default.

The approved Zarts workflows are settled. This document records implementation boundaries; it does not reopen workflow design.

## 2. Approved feature set

1. Regular AAR submissions, evidence, review, scoring and receipts.
2. Hunts: challenge selection, challenge-specific submission forms, review, duplicate-safety checks and reward-role protection.
3. Neophyte Trials and graduation decree.
4. Advanced Trials, including Officer Trials.
5. Promotion and rank progression.
6. AAR Points administration and ledger.
7. Honors and Honor history.
8. OrduHistory member profile.
9. Leaderboard.
10. Double AAR Points event.
11. Audit log and controlled cleanup.
12. Member departure/rejoin lifecycle and recovery.

Terminology in Zarts user-facing output: AAR Points, OrduHistory, Hunts, Neophyte Trials and Advanced Trials. Do not expose Servitor terms such as Saga Points, Saga History, Ordeals, Iron Wolves or Packs.

## 3. Proposed application structure

Keep the Discord entry point small. Separate transport/event handling, authorization, feature workflows, persistence and scheduled jobs.

```text
zarts/
  src/
    index.js
    config/
      env.js
      ids.js
    discord/
      client.js
      deploy-commands.js
      events/
        ready.js
        interaction-create.js
        reaction-review.js
        member-join.js
        member-remove.js
    permissions/
      roles.js
      policies.js
      command-permissions.js
      review-permissions.js
    database/
      client.js
      migrations/
      repositories/
        members.js
        aar.js
        hunts.js
        trials.js
        promotions.js
        points.js
        honors.js
        leaderboard.js
        audit.js
        double-aar.js
    features/
      aar/
      hunts/
      neophyte-trials/
      advanced-trials/
      promotions/
      points/
      honors/
      orduhistory/
      leaderboard/
      double-aar/
      audit/
    jobs/
      scheduler.js
      leaderboard-refresh.js
      pending-aar-escalation.js
      audit-cleanup-reminder.js
    services/
      member-departure.js
      member-reconciliation.js
      evidence.js
      role-reconciliation.js
  test/
  docs/
```

This is a logical separation, not a requirement to create dozens of tiny files immediately. Keep cohesive modules together and split only where it improves testability or isolates a clear responsibility.

## 4. Persistence design

Use a separate Zarts Turso database through the asynchronous `@libsql/client` API. Do not connect Zarts to Servitor's database. Do not use the legacy SQLite database as a runtime store.

Initial schema domains:

- Identity and membership: member state, main rank, auxiliary department/rank, membership lifecycle.
- AAR: reports, participants, evidence references, review decisions, point ledger.
- Hunts: challenge configuration, submissions, completers, participants, evidence, review/audit state, reward-role reconciliation.
- Trials: trial definitions, submissions, completers, evidence, progress, approvals and graduation state.
- Promotions: promotion records and rank changes, with actor and timestamp.
- Points: append-only AAR Points ledger and controlled adjustments.
- Honors: Honor definitions, active awards, award/revocation history and display settings.
- Double AAR: persistent event window, activation/cancellation actor and eligibility captured at submission time.
- Audit: permission-denial events and protected cleanup records.
- Settings: persistent Discord message references and scheduler state.

Use foreign keys and indexes based on actual query patterns. The leaderboard must be calculated from ledger data in the database, not by scanning Discord members. Point changes and their audit records must share a transaction. Review decisions must be pending-only and idempotent so a submission cannot be awarded twice.

Do not create a destructive migration or production database connection during preparation.

## 5. Centralized permissions

One permission policy source must drive slash commands, buttons, modals, reaction reviews and help output. Avoid separate role checks scattered across handlers.

Approved policy boundaries to implement:

- Main hierarchy: Great Khan, Administrator, High Officer, Auxiliary Officer, NCO.
- Auxiliary department ranks are separate from the main Chapter rank.
- Battle Line trial review: NCO and High Officer.
- Bladeguard and Sternguard Veteran trial review: Great Khan, Administrator and Spearpoint Officer.
- Neophyte Trial approval: authorized officer; self-approval permitted only for Neophyte Trials.
- Officer Trial self-approval is prohibited.
- Hunt safety review: NCO, Auxiliary Officer, High Officer, Administrator and Great Khan; NCO and Auxiliary Officer have equal authority for this review.
- Hunt reward-role removal/correction: High Officer or above only.
- Double AAR: Great Khan, specifically authorized user ID `560078464368115714`, or the future authorized role once configured.
- Audit view/cleanup and panel publication: Administrator and Great Khan.
- AAR point adjustment and promotion: NCO and above.
- Honor award/removal/history/list: High Officer and above; rename/layout: Administrator and Great Khan.

Known fixed identifiers:
- Spearpoint Officer user ID: `1581332000965656616`
- Double AAR authorized user ID: `560078464368115714`
- NCO Review channel: `1581296602000261220`
- Gathering of Khans channel: `1579891035788808344`

Other Discord role/channel IDs belong in environment configuration and must be validated before runtime. Never hardcode bot tokens or database credentials.

## 6. Member departure and rejoin safety

This is a required Zarts-specific implementation, not a reuse of Servitor's current tenure-only handler.

On `GuildMemberRemove`, delete all personal Chapter data in one database transaction: AAR Points and score history, rank/progression, trial records, Hunt records, Honors/history, Gene Seed/Armoury Data and other member-linked records. If any step fails, roll back the complete deletion.

A returning member starts as a new Neophyte with zero AAR Points and no prior progression. Do not retain a departure archive or offer restoration.

After reconnect, perform one complete member-list verification to catch missed departure events. An incomplete or failed Discord member fetch must never be treated as proof that absent members have left. Do not run weekly full-member scans.

## 7. Persistent scheduled work

Persist job state and use idempotent execution so restarts do not duplicate messages or rewards.

- Leaderboard refresh: Wednesday at 12:00 WIB.
- Pending AAR escalation checks: hourly.
- Audit cleanup reminder: first day of each month at 12:00 WIB, visible only to Administrator and Great Khan in Gathering of Khans.
- Double AAR: configured duration, automatic expiry, explicit stop command; expired events remain ended after restart.

The audit cleanup itself is manual, requires preview and confirmation, removes records older than 30 days, and writes a protected cleanup record. No automatic audit deletion.

## 8. Servitor reuse assessment

Reusable patterns after adaptation:

- Shared async Turso client and transaction lifecycle from `turso-database.js`.
- Schema initializer and migration discipline from `core-database-schema.js` and `feature-database-schemas.js`.
- Transactional AAR persistence patterns from `aar-database-turso.js`.
- Evidence attachment/thread and review-message recovery patterns from `index.js`.
- Trial submission/progress transaction patterns from `trial-database-turso.js` and `trial.js`.
- Honor persistence patterns from `honor.js`.
- Leaderboard query/message update pattern from `leaderboard.js`.
- Image/evidence processing patterns where still required.

Must be redesigned or replaced:

- Servitor role names, rank hierarchy, permission checks and environment variable names.
- Saga Points and Saga History data model/display.
- Ordeal naming and challenge configuration; adapt only the reusable Hunt mechanics.
- Servitor trial categories, progression rules and graduation roles.
- Tenure-only member departure handling.
- Double Saga naming/eligibility and event commands.
- Legacy command names and help text.

The reference branch's migration notes explicitly state that remote Turso validation, a real-data migration rehearsal, remote recovery testing and live Discord acceptance were still outstanding. Passing syntax/unit tests alone must not be treated as production readiness.

## 9. Implementation sequence

1. Foundation: project scripts/dependencies, environment validation, Discord client, Turso client, schema migration runner, centralized permissions.
2. Member identity and lifecycle: member records, safe departure transaction, rejoin defaults, reconnect reconciliation.
3. Points foundation: append-only AAR Points ledger, audit transaction helpers, leaderboard query.
4. Regular AAR: submission, evidence, review, exactly-once scoring, receipt and recovery.
5. Hunts: configurable challenge catalogue, dynamic forms, review, duplicate alerts and protected reward-role handling.
6. Trials: Neophyte Trials, Advanced Trials and Officer Trials with the approved eligibility/reviewer rules.
7. Promotion and rank hierarchy, including auxiliary department ranks.
8. Honors and OrduHistory.
9. Double AAR event.
10. Audit commands, protected cleanup and monthly reminder.
11. Persistent scheduler, recovery and operational safeguards.
12. Full validation and controlled deployment preparation.

## 10. Validation gates

For each feature, test business rules, permissions, duplicate submissions, concurrent review attempts, transaction rollback, bot restart recovery and Discord API failure paths.

Before any live cutover:
- Run syntax checks and automated tests.
- Use a dedicated disposable Turso database for integration tests.
- Verify schema migrations and foreign-key behaviour remotely.
- Test member departure rollback and incomplete member-fetch safety.
- Test permission matrix using representative roles/users.
- Test evidence upload, review, role grant and role-conflict paths in a test Discord server.
- Test scheduler restart/missed-run recovery and duplicate prevention.
- Verify backups and restore into a separate disposable database.
- Keep production credentials and production data out of rehearsal.

A feature is not complete merely because its code exists; it must pass its relevant validation gates.


## 11. Current implementation status

The following implementation areas are present in the `development` branch:

| Area | Code status | Remaining validation |
|---|---|---|
| Node.js/Discord/Turso foundation | Implemented | Live Discord login and remote Turso connection |
| Database migrations and repositories | Implemented | Apply to a fresh disposable remote database |
| Centralized permissions and audit denials | Implemented | Verify against real Discord roles |
| Member departure, rejoin and reconnect reconciliation | Implemented | Test on a dedicated Discord test server |
| Regular AAR, evidence and review | Implemented | Test real uploads, threads and reactions |
| Hunts, duplicate safety and reward protection | Implemented | Populate approved challenge catalogue and reward-role IDs; test in Discord |
| Neophyte Trials and graduation | Implemented | Configure panel/review channels and verify decree publication |
| Advanced and Officer Trials | Implemented | Configure panel/review channels and test the complete evidence/review flow |
| Promotion and rank progression | Implemented | Verify role hierarchy and selected Brotherhood role grants |
| AAR Points adjustments and ledger | Implemented | Test with live server roles |
| Honors and OrduHistory | Implemented | Add any future Honor artwork; verify the card in Discord |
| Leaderboard and Double AAR Points | Implemented | Verify channel access and live event announcements |
| Audit commands and cleanup reminder | Implemented | Verify private-thread permissions and file delivery |
| Persistent scheduler and recovery | Implemented | Test restart and missed-run behaviour on the remote database |
| Backup and restore tooling | Implemented | Perform a disposable remote restore rehearsal |
| Automated CI | Passing on Node.js 22 | Continue running on every development update |
| Remote Turso smoke test | Script implemented with empty-database guard | Requires a newly created disposable Turso database |
| Live Discord acceptance | Not yet run | Requires bot credentials and final channel/role configuration |

### Configuration still required before live acceptance

- Discord bot token, application/client ID and target guild ID.
- AAR review channel, Hunt review channel, Neophyte Trial panel/review channels, and Advanced Trial panel/review channels.
- Hunt challenge definitions and their reward-role IDs.
- Spearpoint Brotherhood role ID and auxiliary department/rank role IDs.
- A dedicated disposable Turso database for the remote smoke test.

Existing fixed Chapter role IDs and known channel IDs are already represented as defaults in `src/config/env.js`; environment variables can override them. Do not copy production Turso credentials into the remote test variables.

No production database migration, live Discord deployment, or cutover has been performed.
