# Zarts Development Log and Agreed Requirements

Last reviewed: 2027-01-03  
Repository: `edchidna/zarts`  
Application-code baseline on `main`: `14c689b0fa49c6e78674e9b650f3aab8278fe7cd` (subsequent commits in this update are documentation-only)  
Current release record: Keshig PRs #4–#6, Laurel Honors PR #7, Honor Insignia PR #8, and Isolated User PRs #9–#10 are merged into `main`.

This file is the working record of agreed behaviour, implementation status, verified discrepancies, and decisions that must not be silently changed. Update it when a requirement is approved, implemented, tested, or deliberately rejected. Do not treat a code change or a test expectation as approval to change a Chapter rule.

## 1. Project and release rules

- Zarts is one bot/application with separate test and live app/database configurations.
- Discord roles are the source of truth for a member's current rank and affiliation. Database progression records support history and workflows, but must not override the current Discord role display.
- The live Render service deploys from `main`. A commit or merge to `main` can therefore trigger a live deployment.
- Keep feature work off `main`. Use a reviewable branch and CI first.
- Keshig implementation and its eligibility overrides were merged through PRs #4–#6. Do not infer successful Render deployment from a GitHub merge; deployment must be checked separately.
- Never claim a deployment, background task, or test has completed unless the corresponding result has been observed.
- Prefer read-only inspection and GitHub Actions for validation. Do not run untrusted local scripts or use live credentials for testing.
- Do not change live database records or run migrations against the live database as part of ordinary code inspection.

## 2. Feature inventory — current code on main

This is a source-code audit, not a claim that every Discord workflow has been manually tested in the live server.

| Area | What the current code contains | Audit notes |
|---|---|---|
| AAR submission | Operations, Stratagems, Siege and PVP forms; up to two additional Brotherhood Members; evidence uploads; persisted submissions and review references. | The AAR panel also links users to Hunts. |
| AAR scoring | Operations: Substantial 1, Ruthless 2, Lethal 3, Absolute 4. Stratagems: Substantial 4, Absolute 5. Siege: 3/4 per completed five-wave group for Substantial/Absolute. PVP: Victory 3, Defeat 1. Gene Seed +1; Armoury Data +0.5 each; Brotherhood bonus +1 for more than one participant. | Double AAR doubles base plus resource bonuses, not the Brotherhood bonus. |
| AAR review | Reaction-based approve/reject; participant self-review blocked; transactional point/resource awards; review card updated with decision and point totals. | The Isolated User keeps the normal calculated AAR value on the report but receives zero actual positive point awards; see section 15. |
| Hunts | Catalogue-driven challenge forms using Operations, Stratagems, Siege or PVP; evidence; review reactions; duplicate/safety flags; reward-role reconciliation and manual discrepancy resolution. | The current catalogue contains more than the seven Hunts described in the older root README. Do not assume the README's count is current. |
| Neophyte Trials | Single-button panel; Trial Completers, Trial Selection, Brotherhood Members and evidence; distinct completer/participant rules; progression and graduation/decree workflow. | The Neophyte modal serialization test passes in the latest CI. NCO+ Neophyte self-review is an owner-approved exception; see section 11. |
| Advanced Trials | Veteran, Bladeguard Veteran and Sternguard Veteran categories, plus Officer Trials. Eligibility, pending-completion claims, applicant progression and evidence are implemented. | The Advanced/Officer modal serialization test passes in the latest CI. |
| Officer Trials | Sergeant, Veteran Sergeant, Lieutenant and Khan selection; eligibility and category-specific review/progression. | Report cards now use specific trial titles (for example, SERGEANT TRIAL); one old test still expects the generic OFFICER TRIAL title. |
| Promotions | Main, Officer and Auxiliary promotions; permitted Brotherhood/affiliation selection; eligibility checks; role changes; promotion records, decrees and nickname updates. | Promotion decree wording is controlled by the approved template. Do not invent replacement wording. |
| Rank/member lifecycle | First-start role bootstrap, member join/departure handling, guild reconciliation, queued role actions and rank-role synchronization. | Current rank display must continue to follow Discord roles. |
| AAR Points | Officer-controlled add/deduct with a required reason and audit record; ledger-based balances. | Positive awards are blocked for the one exact Isolated User ID; other members and historical balances are unchanged. |
| Double AAR | Great Khan or specifically authorized user can start/stop a timed event. Eligibility is captured at submission so later review does not erase the doubled status. | Does not apply to Trials. |
| Leaderboard | Weekly Top 10 from approved AAR points for Wednesday 12:00 WIB to the following Wednesday 11:59 WIB; updates the stored leaderboard message. | No refresh on every report submission. |
| Honors | Give, remove, list, history, rename and layout controls; role-based permission restrictions; Reclusiam/Purity Seal exception. | Honor management and settings have different authority levels. |
| OrduHistory | Public profile view; current main/Officer/Auxiliary rank display is derived from Discord roles; profile includes points/resources/honours. | Do not use stale database rank fields to display current rank. |
| Audit | Audit export and confirmed restricted cleanup of records older than 30 days, retaining a protected cleanup record. | Audit access is restricted to Administrator/Great Khan. |
| Scheduler | Persistent due-time processing for pending AAR/Hunt notifications and Hunt safety alerts; weekly leaderboard; monthly audit-cleanup reminder. | It is not simply an hourly cron job. Root README wording should be updated to describe the persisted due-time/wakeup behaviour accurately. |
| Decrees | Neophyte graduation and promotion decree publication/recovery with approved templates and idempotency protections. | Preserve exact approved text and signer rules. |
| Help/commands | `/help` filters commands through the permission policy; slash commands are registered by `src/deploy-commands.js`. | Keep help visibility consistent with actual command execution. |

### Agreed feature that still needs a code-presence check

**Absence/comeback workflow (agreed requirement):**
- `/absence` and `/comeback` are self-service for all Chapter members; no rank restriction.
- A member with an active absence must submit comeback before starting another absence.
- One read-only `#absence-and-comeback` channel; Zarts is the only poster. Do not create a duplicate High Officer notice channel.
- Regular heading: `Brother Absence`; NCO+ heading: `Officer Absence`.
- Include duration/days, optional reason, submission timestamp and expected return timestamp in local WIB.
- This workflow was not found in the current startup registration or slash-command list during this audit. Treat it as **not yet confirmed/implemented on main**, not as a live feature.

## 3. Agreed rank and Chapter rules

- Discord roles remain the source of truth.
- Scout promotion is Scout role plus 50 AAR Points only, under the approved promotion workflow.
- Battle-Brother promotion is officer-issued after the agreed eligibility conditions; it is not an automatic promotion. On Battle-Brother promotion, remove Windspeaker; the officer selects Eagle or Firefist.
- Proven Warrior at 500 AAR Points is the gateway to the Veteran trial; it does not itself promote the member to Veteran. The member remains Battle-Brother until the relevant promotion process.
- Veteran and higher main ranks do not retain Battle-Brother.
- Officer and Auxiliary progression are separate from the main Chapter rank.
- Auxiliary department names and ranks must use the approved current terminology: Mechanicus, Reclusiam, Librarius, Apothecarion, Iron Khan, Chief Stormseer, etc. Do not reintroduce retired names.
- Promotions must preserve the approved role-add-before-role-remove and verification behaviour. A failed role change must remain recoverable and auditable.
- Officer selects the Brotherhood/affiliation allowed for the target rank; the bot must not choose one automatically.

## 4. Agreed Hunt rules

- Officers decide whether a Hunt submission satisfies the challenge. The bot records the submission, evidence, review decision and reward state; it must not independently declare a Hunt complete or fraudulent.
- Duplicate/safety detection may flag a submission for human review; a flag is not an automatic rejection or fraud finding.
- Reward discrepancies are resolved only by High Officer and above. NCOs may investigate but cannot authorize reward-role removal.
- Reward roles and AAR/resource awards must be idempotent and not granted repeatedly for the same eligible claim.
- Solo challenges must truly omit the Brotherhood Member selector and validate the solo requirement during officer review.
- Preserve the approved challenge-specific form fields and challenge descriptions. Do not add hidden damage counters or unapproved form fields.
- Current code catalogue includes the approved Thunder of the Steppe → Thunder Rider role and Great Khan's Pursuit → Khan's Quarry role mappings. Keep the configured role IDs unchanged unless the owner approves a change.
- The AAR/Hunt review workflow must preserve evidence and update the original review card after a decision.

## 5. Keshig Trials — complete agreed specification

**Status:** Implemented and merged into `main` through PR #4. PRs #5 and #6 subsequently added the approved eligibility overrides. Render deployment status is not verified by this log update.

### 5.1 Shared selection and participant rules

- The Keshig Trials category is available from the existing Advanced Trials panel.
- The Keshig dropdown contains both **Ebon Keshig** and **Golden Keshig**. Neither option is hidden or disabled.
- Eligibility is checked after the member chooses a trial and checked again at final submission.
- Ineligible users receive the required rank, required AAR Points and their current AAR Points.
- Submitter is automatically included as a participant.
- Submitter is **not** automatically a Trial Completer. Trial Completers must be explicitly selected in their own selector.
- Trial Completers and Brotherhood Members are separate selections.
- Every Trial Completer must also be a participant.
- Submitter may be explicitly selected as a Trial Completer. Do not ask the submitter to select themselves again as a Brotherhood Member.
- Other Trial Completers must be included in Brotherhood Members to become participants.
- Maximum participants: three total (submitter plus up to two other Brotherhood Members).
- Maximum Trial Completers: three. Reject bots.
- Staged flow: choose Keshig trial → select Trial Completers → select Brotherhood Members → complete the form and upload evidence.
- Staged selections use a short-lived database draft (30 minutes); do not try to put Discord UserSelect components inside a modal.
- Do not change the existing Neophyte, Advanced or Officer Trial participant/completer workflows as part of Keshig work.

### 5.2 Ebon Keshig

- Uses the PVP-style form.
- Allowed modes: Capture and Control, Seize Ground, Annihilation.
- Helbrute Onslaught is excluded from Ebon Keshig only; do not remove it from the ordinary PVP AAR form.
- Result choices: Victory or Defeat.
- NCO and above review.
- Only an approved Victory awards progress.
- Each approved Victory gives +1 to every explicitly selected Trial Completer.
- Individual progress is capped at 5/5.
- Defeat awards no progress.
- Report card shows each Trial Completer's individual progress as `x/5`.

### 5.3 Golden Keshig

- Uses the Operation-style form: Map Selection, Gene Seed, Armoury Data, Brotherhood Members, Trial Completers and Evidence.
- Difficulty is fixed to Absolute; there is no difficulty selector.
- Use exactly the existing 13 Operation maps, with no additions or removals:
  1. Inferno
  2. Decapitation
  3. Vox Liberatis
  4. Reliquary
  5. Fall of Atreus
  6. Ballistic Engine
  7. Termination
  8. Obelisk
  9. Exfiltration
  10. Vortex
  11. Reclamation
  12. Disruption
  13. Purgation
- Exclude `Other / Not Listed`.
- Each approved report grants one completion for the selected map to each selected Trial Completer who has not already completed that map.
- A member who already completed the map may still be selected; that member receives no duplicate credit, while eligible teammates still receive credit.
- Track progress independently for every Trial Completer and every map.
- Pending and rejected reports grant no progress.
- Report cards show completed maps only, grouped vertically by member. Do not display a long list of all 13 maps for every member.
- If a member has no completed maps, show a concise `No maps completed yet`.

### 5.4 Keshig review, storage and exclusions

- NCO+ review authority; participant self-review is blocked.
- Approval/rejection, progression award, pending-claim release and audit record must be transaction-safe and idempotent.
- Audit event names are separate from normal Trial audit event names.
- Report card titles:
  - `ZARTS // EBON KESHIG TRIAL`
  - `ZARTS // GOLDEN KESHIG TRIAL`
- Label Keshig report identifiers as `Keshig Trial #...` so they cannot be confused with normal Trial IDs.
- Pending/rejected cards must not display awarded progression.
- Keshig does **not** award AAR Points, trigger automatic promotions, grant Hunt rewards, or refresh the leaderboard.
- Do not add any unapproved eligibility bypass or change existing trial policy to make Keshig work.

## 6. Current Keshig implementation and release status

- PR [#4](https://github.com/edchidna/zarts/pull/4) merged to `main` as `f36b619c00678a0f7ac5bb92a2ad81c9d8a494d9`.
- PR [#5](https://github.com/edchidna/zarts/pull/5) merged as `6dc3bf0b0dd6d45e692ac360ca3e9c209df977f7`.
- PR [#6](https://github.com/edchidna/zarts/pull/6) merged as `7f45cebdc6207bec3e2347a60645fb3d26873e27`.
- The implementation includes migrations `035_keshig_trials.sql` and `036_keshig_submission_drafts.sql`, the dedicated Keshig repository, staged selectors, eligibility checks, review handling, report-card progression and focused tests.
- The later Laurel Honors migration `037_laurel_honors.sql` is now the latest migration on `main`.
- These merges do not by themselves prove the Render deployment completed; verify Render separately.

## 7. Current CI baseline failures — checked 2027-01-01

The latest main CI run after the Isolated User merges is run #950 on commit `a20b58f4dfbecf517c47cc90d6e5d7ffee1a3e24`: JavaScript syntax passed; the full suite reported 124 passed and 3 failed. The same three failures were already present on the base main commit in run #948, before PR #9. PR #9 run #949 and PR #10 run #951 also reported the same three failures, while all new Isolated User tests passed.

1. **Integration migration expectation is stale** — `test/database.integration.test.js`, test `local libSQL migrations, AAR approval and member departure cleanup`, expects the applied migration list to end at `036`; current `main` also applies `037` (`037_laurel_honors.sql`).
2. **Keshig approved-card title assertion** — `test/discord-builders.test.js`, test `Keshig approved cards show only each completer individual progression`, expects the older `ZARTS // GOLDEN KESHIG TRIAL` title. Current output is `ZARTS // ZARTS // KESHIG TRIAL`. Review the approved Keshig display rename and the duplicate prefix before changing either the implementation or expectation; do not silently revert the approved display name.
3. **Keshig migration expectation is stale** — `test/keshig.test.js`, test `Keshig progression is individual, approval-only, duplicate-safe and capped`, expects latest migration `036`, while the migration runner correctly returns `037`.

These three failures are confirmed baseline failures because they also occur on main before the Isolated User change. Do not describe the full CI suite as green. The CI syntax step passes, and the added Isolated User tests pass.

## 8. Documentation and code discrepancies found in this audit

- Root README says there are seven Hunts; current `src/features/hunts/catalogue.js` contains additional approved challenges beyond that count. Update the README from the actual catalogue after confirming the current approved list.
- Root README describes pending AAR escalation as hourly. Current scheduler uses persisted due-time notification records and scheduler wakeups; `nextHourlyRun` is retained only as a compatibility helper. Correct the wording to match the actual implementation.
- The Neophyte NCO+ self-review exception is an owner-approved rule. Earlier README/test discrepancies must not override that rule; keep the relevant docs aligned when the README is next revised.
- The agreed Absence/Comeback workflow was not found in the current `src/index.js` registration or deployed slash-command list. Keep it marked pending until implemented and tested.
- Neophyte and Advanced/Officer modal serialization tests pass in the latest CI run; the current outstanding failures are the three listed in section 7.
- The root README is a general overview, not a sufficient development decision log. This file is the detailed record; keep both aligned.

## 9. Audit follow-up order

1. Resolve the three current CI failures listed in section 7, preserving approved Keshig wording and migration history.
2. Reconcile the root README's Hunt count and scheduler wording against current code.
3. Confirm/implement the agreed Absence/Comeback workflow only when authorized; do not claim it exists until registered, persisted and tested.
4. Verify Render deployment status for the latest main commits; a GitHub merge is not proof that Render deployed successfully.
5. Review the `testing` branch separately before any integration: it was 7 commits ahead of and 68 commits behind the application-code baseline `14c689b0fa49c6e78674e9b650f3aab8278fe7cd`, with changes in Hunt catalogue, Hunt Discord flow and Hunt tests. Do not merge it wholesale without reviewing the divergence.

## 10. Change log

- 2026-12-28 — Initial source-code audit and agreed-requirements record created. Captures feature inventory, Keshig decisions and historical CI findings.
- 2027-01-01 — Main feature/release state refreshed after PRs #4–#10. Added the Isolated User implementation and validation record in section 15; corrected obsolete Keshig merge status and current CI baseline. No live database was modified and no Render deployment was performed or verified.


## 9. Continued read-only feature audit — 2026-12-28

Audit branch: `main` at the previously recorded baseline. No code or live configuration was changed during this pass.

### Confirmed findings

1. **Absence/comeback is not registered:** `src/index.js` and `src/deploy-commands.js` contain no absence/comeback handler or slash commands. This remains unimplemented/unconfirmed on main.
2. **Auxiliary promotion labels are stale:** `src/deploy-commands.js` exposes department choices as Techmarines, Chaplains, Stormseers and Emchis. The current approved terminology uses Mechanicus, Reclusiam, Librarius and Apothecarion. Internal department keys may remain legacy identifiers, but user-facing labels need review. No code change made.
3. **README Hunt catalogue count is stale:** root README says seven Hunts; `src/features/hunts/catalogue.js` currently contains 15 challenge entries. The actual catalogue includes the newer Thunder of the Steppe / Great Khan's Pursuit entries and further challenges. Documentation needs reconciliation against the approved catalogue.
4. **README scheduler description is stale:** README describes hourly pending AAR escalation. `src/jobs/scheduler.js` processes persisted due-time notification rows and schedules wakeups based on database deadlines; the hourly helper is explicitly retained only for compatibility. Documentation needs updating.
5. **Neophyte reviewer authority conflict remains unresolved:** `src/permissions/policies.js` grants Neophyte review at NCO rank and above, while README says High Officer, Administrator and Great Khan. Do not change policy until the owner confirms the intended hierarchy.
6. **Neophyte self-review scope appears broader than the documented rule:** `src/discord/events/trial-review.js` passes `allowNeophyteSelfReview` for any reviewer who satisfies `canReviewNeophyteTrial`. The repository then permits that reviewer when they are either the submitter or any recorded participant. README says the submitter may approve their own Neophyte submission and other selected participants cannot approve it. This means an NCO+ selected participant may be allowed to review their own participation, not just the submitter. Confirm desired rule before changing it.
7. **Hunt review lacks the per-message in-memory lock used by AAR and Trial review:** the repository's `reviewHuntSubmission` transaction checks pending state and conditionally updates the pending row, which appears to provide the key single-decision guard. Still include concurrent approve/reject and duplicate side-effect tests in the validation audit; do not call the handler race-safe solely from visual inspection.

### Areas inspected in this pass

- Startup and slash-command registration: `src/index.js`, `src/deploy-commands.js`.
- Permission policy and command gate: `src/permissions/policies.js`, `src/permissions/command-permissions.js`.
- Scheduler and wakeup mechanism: `src/jobs/scheduler.js`, `src/jobs/scheduler-wakeup.js`.
- Configuration loading and warnings: `src/config/env.js`, `src/config/validate.js`.
- AAR, Hunt and Trial interaction/review handlers.
- Main/Officer/Auxiliary rank definitions, Trial eligibility, promotion persistence, Hunt catalogue.
- Member lifecycle reconciliation, auxiliary role sync, role bootstrap and pending rank-role recovery.
- Database client transaction and shutdown handling.

### Still outstanding

- Trace every feature's complete interaction-to-repository-to-Discord side-effect path.
- Inspect all relevant repository functions, migration constraints and indexes, especially idempotency and failure recovery.
- Verify permission boundaries and rank/affiliation edge cases against approved Chapter rules.
- Review tests by feature and identify untested negative/concurrent cases.
- Validate the five known baseline CI failures and obtain owner decisions on policy conflicts.
- Perform disposable-database and test-server checks only; no live database or live server testing during this source audit.

This pass is a partial technical audit, not an exhaustive completion claim.

### 2026-12-28 — Neophyte modal wording correction

- Replaced the 101-character Neophyte Brotherhood Members field description in `src/features/trials/discord.js` with: `You or another participant must hold NCO rank or above.`
- The previous wording was not an established Neophyte requirement statement; it had been introduced as an overlong explanation and was not retained.
- This is a text-only change. Selection counts, participant eligibility logic, Trial Completer rules, and review permissions were not changed.
- Commit: `1b4260ebb9ed610b470e917c8838c5cf68d270d0` on `feature/keshig-trials`.
- Checked GitHub Actions runs for this commit under both `pull_request` and `push`; no runs were returned at the time of the check. Test execution therefore remains unverified and must not be reported as passing.



## 11. Development-log correction and Keshig branch audit refresh — 2026-12-28

This entry supersedes earlier audit wording wherever it conflicts with the user's clarified project baseline or the source checks below.

### Project boundary confirmed by the owner

- Existing Zarts functionality and its approved rules are considered settled and working. The current implementation is not being redesigned or re-audited as a list of proposed feature changes.
- The active implementation objective is Keshig Trials. Existing AAR, Hunts, Neophyte/Advanced/Officer Trials, permissions, promotions, ranks, terminology, nickname behaviour, leaderboard, Honors, OrduHistory, scheduler and lifecycle workflows are to be preserved.
- Read-only inspection is permitted. Record findings in this log; do not change existing application behaviour, reopen settled decisions, merge PR #4, or deploy.
- A source/test/documentation mismatch is not permission to change an approved live workflow. First compare it with the owner's established decisions; preserve the agreed behaviour.

### Neophyte rule correction

The earlier audit incorrectly left the Neophyte participant-rank and self-review rules open. The owner reconfirmed:

- The submitter is automatically included in the Neophyte Trial participant set.
- The submitter counts toward the NCO+ participant requirement. If the submitter is NCO or above, no second NCO+ participant is required. If the submitter is below NCO, another participant must be NCO or above.
- An NCO+ member may approve their own Neophyte report. This is an intentional Neophyte exception, not a reason to change the general AAR/Trial self-review rules.
- The source paths checked are `src/features/trials/discord.js`, `src/permissions/policies.js`, `src/discord/events/trial-review.js` and `src/database/repositories/trials.js`.
- Do not change this established Neophyte behaviour to satisfy an outdated assertion or README sentence. Do not reopen the policy as an unresolved decision.

### Terminology and labels correction

- The previous audit's statement that the Auxiliary terminology must be reworked was not a valid implementation task. Current user-approved terminology and the existing department/affiliation distinction are settled.
- The repository intentionally retains stable internal department keys such as `techmarines`, `chaplains`, `stormseers` and `emchis`. These keys are used by configuration, progression and role lookup; they are not, by themselves, proof that user-facing terminology is stale.
- Current configuration supports the approved affiliation environment names `MECHANICUS_ROLE_ID`, `RECLUSIAM_ROLE_ID`, `LIBRARIUS_ROLE_ID` and `APOTHECARION_ROLE_ID`, while retaining compatibility fallbacks for earlier variable names. Current rank mappings include titles such as Iron Khan and Chief Stormseer.
- Preserve the agreed nickname format and current title/affiliation behaviour. Do not perform a terminology sweep or rename internal database/configuration keys as part of Keshig work.

### Keshig source verification refresh

Inspected the current `feature/keshig-trials` source for the panel and modal flow, eligibility, staged selection, repository transactions, migrations, review handler, report cards and focused tests.

Verified in source:

- Ebon Keshig eligibility: Veteran rank and 500 AAR Points.
- Golden Keshig eligibility: Bladeguard Veteran or Sternguard Veteran rank and 1,500 AAR Points.
- Eligibility is checked when the trial is selected and again when the final modal is submitted.
- Both Keshig options remain visible. The submitter is automatically a participant, but is not automatically a Trial Completer.
- Trial Completers are explicitly selected. Other selected completers must also be included as Brotherhood Members; the submitter is not selected again as a Brotherhood Member. The UI rejects selecting the submitter in that selector.
- Maximum squad size is three total: submitter plus up to two additional Brotherhood Members. Up to three completers are supported within that squad.
- Selection state is stored in a user-bound database draft that expires after 30 minutes.
- Ebon uses Capture and Control, Seize Ground or Annihilation; only approved Victory awards progress, Defeat awards none, and individual progress is capped at 5/5.
- Golden uses the exact 13 Operation maps, fixed Absolute difficulty, Gene Seed and Armoury Data. Per-member map completion is unique; an already-completed map does not prevent eligible teammates receiving credit.
- The report-card builder displays completed Golden maps only, with `No maps completed yet` for a member with no completed maps.
- Keshig review is NCO+ and blocks participant self-review. Approval/rejection, progression, pending-claim release and audit writes are handled in the Keshig repository transaction.
- Keshig has dedicated migrations `035_keshig_trials.sql` and `036_keshig_submission_drafts.sql`, separate progression tables and Keshig-specific audit event names.
- Keshig does not award AAR Points, trigger promotion, grant Hunt rewards or refresh the leaderboard.

### Current CI and release state

- Branch: `feature/keshig-trials`.
- Latest branch commit at this audit: `6652c3bf0730b82c36e4640839521d73ea57a7e8`.
- Historical snapshot only: PR #4 was open/draft at the time of this 2026-12-28 audit. It was subsequently merged; see sections 6 and 15.
- A GitHub Actions run did execute for the latest commit: run `52287130396`, workflow run #930. The JavaScript syntax step passed; the test step failed. This supersedes the earlier note that no workflow run existed for the latest wording commit.
- The latest run's detailed test output was not available through the read-only result used for this audit. Do not claim a current failure count or assert that the earlier five failures all remain unchanged without retrieving that run's test output.
- The earlier verified baseline remains useful historical evidence: five test failures were present on both main and the earlier Keshig PR run. Their causes and the exact earlier run IDs are documented above. The Neophyte wording correction reduced the overlong Brotherhood Members description on the Keshig branch; its presence in the latest commit does not establish that the full test suite now passes.
- No application code was changed in this audit. No merge to main and no Render deployment occurred.

### Documentation status and audit boundary

- The repository README and older implementation plan contain historical setup and feature summaries. They are not a replacement for the owner's more recent approved decisions or this development log.
- The Hunt catalogue source currently contains 15 entries; the README's older seven-Hunt summary is stale documentation, not evidence that the running Hunt workflow should be changed.
- The scheduler source uses persisted due-time notification records and wakeups; older README wording that describes only hourly escalation is an outdated summary, not a request to change scheduler behaviour.
- This pass inspected the repository tree, current branch and PR state, configuration, startup/command registration, permissions, Trial and Keshig workflows, review cards, core AAR/Hunt repositories, rank/role synchronization, migration runner, Keshig migrations and focused tests. It is a targeted source audit, not a claim that every line of every file or live Discord/Turso behaviour was exhaustively tested.
- Continue using this log as the detailed project record. Historical Keshig implementation validation is retained below; current release and follow-up state is summarized in section 15.


## 12. CI baseline test corrections and successful validation — 2026-12-28

This entry supersedes the earlier section 7 and section 6 CI failure counts where they described the current branch state. The five failures were real in earlier runs, but the current branch has now corrected the three remaining stale test cases after the two modal serialization failures had already cleared.

### Latest verified CI result

- Latest branch commit: `3b612f23f44ca36ad9e9c8ea76f7e91ee4d02137`.
- GitHub Actions run: `52289664574`, workflow run #932.
- Job `validate`: **success**.
- JavaScript syntax check: passed for 103 JavaScript files.
- Full Node test suite: **122 passed, 0 failed**.
- The preceding run #931 on commit `2496fea...` had 119 passed and 3 failed. Its exact remaining failures were the Neophyte repository self-review test, the generic Officer card-title assertion and the Neophyte NCO permission assertion.
- The Neophyte and Advanced/Officer modal serialization tests were already passing in run #931, confirming the earlier modal failures had cleared after the Neophyte field description was shortened.

### Test-only corrections on feature/keshig-trials

The following three test files were corrected to represent the owner's already-approved behaviour. No application source, runtime permission policy, repository logic, database migration, Discord workflow or live configuration was changed by these corrections.

1. `test/database.integration.test.js`
   - The integration test's first Neophyte submission is reviewed by its submitter, who is modelled in the test as a High Officer.
   - Added `allowNeophyteSelfReview: trialKey === 'trial_1'` to the repository test call. This explicitly exercises the existing Neophyte-only self-review exception for the submitter case; the other two submissions continue to use a different reviewer.
   - This does not relax ordinary AAR or non-Neophyte Trial self-review protection.

2. `test/discord-builders.test.js`
   - Changed the Officer card assertion from generic `OFFICER TRIAL` to the approved specific title `SERGEANT TRIAL` for the Sergeant fixture.
   - No card-rendering implementation was changed.

3. `test/permissions.test.js`
   - Changed the Neophyte NCO review assertion to expect `true`, matching the existing `canReviewNeophyteTrial` NCO+ policy and the owner's confirmed Neophyte rule.
   - No permission implementation was changed.

### Release state

- Historical release snapshot as of 2026-12-28: PR #4 was then open/draft. It was subsequently merged to `main`; see sections 6 and 15. The historical statement above is not the current release status.


## 13. Keshig edge-case and failure-recovery review — 2026-12-28

Read-only review of the Keshig submission handler, repository transactions, migrations, eligibility checks, review reaction handler, report-card renderer and focused integration tests. No application code or runtime behaviour was changed during this pass.

### Confirmed protections

- Submission drafts are bound to both a random token and the submitting user, expire after 30 minutes, and are deleted after the submission record is created.
- The final modal rechecks submitter eligibility, re-fetches every participant from the guild, rejects bots/non-members, enforces the three-person squad limit, and verifies that every completer is a participant.
- Golden Keshig's UI and repository validation independently use the same exact 13 Operation map names; neither includes an Other / Not Listed option.
- The pending-completer primary key prevents the same member from having simultaneous pending claims for the same Keshig trial/map. Rejection and approval both release those pending claims.
- The review repository uses a database transaction and a conditional `status = 'pending'` update. Progress awards, progression rows, pending-claim deletion and the Keshig audit event are committed together. A second decision for an already-reviewed submission returns `already_reviewed`, preventing a second progression award.
- Ebon's progression update is capped in SQL at 5. Golden progression uses a per-member/map primary key, so duplicate map credit is prevented even if a duplicate award is attempted.
- The focused Keshig test verifies the 5/5 Ebon cap, Defeat gives no progress, duplicate Golden map selection credits only the teammate who has not completed it, rejected submissions give no progress, and Keshig does not write AAR trial-submission points.

### Recovery gaps and risk assessment

1. **Discord review-card edit after a committed decision — recovery gap, medium priority.**
   - The database decision and progression are committed before the Discord card is edited.
   - If `message.edit()` fails, the handler logs the error and removes the reactions, but does not retry or enqueue a card-reconciliation task. The database remains authoritative, while the visible card can remain in its previous pending state.
   - This does not permit duplicate progression, but it can leave reviewers/submitters seeing a stale card. A future repair should read the stored decision and rebuild the card; it must not re-run the progression award.

2. **Submission publication/linking failure — partial-state edge case, medium priority.**
   - If sending the review card fails before a review message is linked, `discardUnlinkedKeshigSubmission()` removes the still-pending unlinked submission and its dependent rows.
   - If Discord accepts the card but `attachKeshigReviewMessage()` fails, cleanup can delete the database submission while leaving an orphan Discord card with no reviewable database record.
   - Conversely, once the review message is linked, a later evidence-archive or reaction-add failure is caught by the outer submission handler, but the unlinked-only cleanup intentionally cannot delete the linked submission. The submitter may receive a failure message even though a pending review record/card already exists. The pending-completer constraint prevents a straightforward duplicate claim, but the submitter-facing result is ambiguous.
   - Recovery should distinguish pre-publication failure, card-created-but-not-linked, and linked-but-post-processing-failed states. Do not delete a linked submission merely because a later Discord API call failed.

3. **Concurrent Keshig review reactions — database-safe, test coverage gap, low/medium priority.**
   - Unlike the ordinary Trial review path, `processKeshigReview()` does not acquire the in-memory per-message review lock.
   - The repository transaction's conditional pending-to-final status update still ensures only one reviewer can commit a decision and progression. A concurrent loser receives `already_reviewed`; the current source therefore protects database progression from a double award.
   - There is no focused concurrent-review test demonstrating this guarantee or checking the final card/reaction state under racing reactions. Add a deterministic repository-level concurrency test before considering any locking change. Do not treat the missing in-memory lock alone as proof of a double-award defect.

4. **Draft expiry between selection and update — safely rejected later, minor UX edge case.**
   - The Brotherhood selector handler reads the draft and then updates its member list. If the draft expires between those operations, the update returns false; the handler currently does not inspect that return value and may show the modal anyway.
   - Final modal submission re-reads the draft and rejects the expired/missing draft, so this does not bypass expiry or create a submission. The user receives the error later than necessary. A focused test and explicit early response would improve clarity.

### Validation coverage still missing

- No test currently simulates Discord API failures at each submission stage (card send, review-message linking, evidence archival, reaction creation, card edit).
- No test currently forces two Keshig reviewers to race the same pending submission.
- No test currently forces a draft to expire between its read and member-list update.
- These are test/recovery gaps, not confirmed failures of the normal-path progression rules.

### Disposition

- No confirmed Keshig progression-integrity defect was found in the reviewed repository transaction paths.
- The most important remaining operational gap is recovery of Discord card state after a database commit or partial publication.
- Keep these findings scoped to Keshig. Do not redesign settled AAR, Hunt, Neophyte, Advanced or Officer Trial behaviour.
- This was a source-level review; Discord API failure injection and live Discord/Turso recovery have not been exercised.
- Historical release snapshot as of 2026-12-28: PR #4 had not yet been merged. It was subsequently merged; see sections 6 and 15.


## 14. Keshig eligibility override — 2026-12-28

The owner explicitly authorized the same three authorities already approved for Advanced Trial eligibility to bypass Keshig rank and AAR Point requirements:

- Great Khan role.
- Administrator role.
- Designated tester user ID `560078464368115714` (configured through `ADVANCED_TRIAL_TESTER_USER_ID`, with the existing default).

Implementation scope:

- Apply the override to both Ebon Keshig and Golden Keshig.
- Check the override at initial Keshig trial selection, Trial Completer selection, and final modal submission. This closes every Keshig eligibility gate in the Discord workflow.
- Keep the normal rank and AAR Point thresholds unchanged for all other members.
- The override does not bypass active human server membership, participant/completer constraints, squad limits, required evidence, trial-specific form validation, pending-submission protections, or NCO+ review.
- No changes to Keshig progression awards, approval rules, AAR Points, promotions, or Hunt rewards.

Historical implementation note: the Keshig eligibility override was subsequently merged to `main` through PR #6 (`7f45cebdc6207bec3e2347a60645fb3d26873e27`). PR #4 and PR #5 merge commits are recorded in section 6. These earlier feature/release notes describe the state at the time they were written; section 15 is the current release snapshot.
## 15. Current main implementation and release snapshot — 2027-01-01

### Repository and branch state

- Application-code baseline after the Isolated User follow-up: `14c689b0fa49c6e78674e9b650f3aab8278fe7`. Subsequent commits in this update refresh this development log only; no further application source changes were made.
- PR [#9 — Prevent point awards to the Isolated User](https://github.com/edchidna/zarts/pull/9) merged as `a20b58f4dfbecf517c47cc90d6e5d7ffee1a3e24`.
- PR [#10 — Cover deferred Neophyte awards in Isolated User guard](https://github.com/edchidna/zarts/pull/10) merged as `14c689b0fa49c6e78674e9b650f3aab8278fe7cd`.
- PR #7 Laurel Honors merged as `d888da38bf5dbb5c148ab6c2dbf9b088bf4d690b`.
- PR #8 Honor Insignia count merged as `6f36d568ecd7e7406d4c32fd5432fd720476b756`.
- The `testing` branch is divergent: 7 commits ahead and 68 commits behind the application-code baseline `14c689b0fa49c6e78674e9b650f3aab8278fe7cd`. Its unique changes are in `src/features/hunts/catalogue.js`, `src/features/hunts/discord.js` and `test/hunts.test.js`. Review these independently; do not merge the branch wholesale.
- Render deployment status for the current main head has not been verified in this review. Do not claim the live bot is running this commit until Render confirms it.

### Isolated User — approved and implemented rule

**Designated Discord user ID:** `616643491635658786`.

- This is the only isolated account. The check is an exact Discord user ID comparison; it does not use roles, names, squad membership or report ownership.
- The user can submit AAR reports and participate in reports normally.
- AAR scoring and the report's displayed `points_per_participant` remain the normal calculated value. On approval, the actual positive point award recorded for the Isolated User is zero.
- The same positive-award guard applies to the shared point-ledger insertion path used by ordinary AAR awards and Trial awards.
- The deferred Neophyte Brotherhood Member reward finalization path is explicitly covered as well.
- Positive manual `/aarpoint add` adjustments are recorded as zero and the command reports the actual applied amount. Negative manual adjustments remain available through the existing workflow.
- Non-point AAR resource awards are unchanged and continue normally.
- Existing historical point records and balances are not rewritten. No retroactive deletion or adjustment was performed.
- Other members' scoring, point awards, AAR participation, resources, promotions and leaderboard behaviour are unchanged by this feature.
- Keshig progression remains separate and does not award AAR Points.

### Isolated User test coverage and CI

- Added `test/isolated-user-points.test.js`.
- Tests cover exact-ID scope, unchanged awards for ordinary users, normal AAR calculated points with zero actual isolated-user award, preserved AAR resource awards, positive manual adjustment suppression, and deferred Neophyte Brotherhood rewards.
- PR #9 CI run #949: syntax check passed; 124 tests passed and 3 failed. All three failures were already present on base `main` in run #948.
- PR #10 CI run #951: syntax check passed; 125 tests passed and the same 3 baseline tests failed. The new deferred Neophyte regression test passed.
- Post-merge main CI run #950: syntax check passed; 124 tests passed and the same 3 baseline tests failed.
- Latest main CI run #953, after the documentation refresh: syntax check passed; 125 tests passed and the same 3 baseline tests failed (128 total).
- The three remaining failures are listed in section 7. No Isolated User test failed in these runs.
- CI is therefore **not fully green**. Do not attribute the three baseline failures to PRs #9 or #10.

### Honor updates now present on main

- PR #7 configured Honor slots 6–8 as Green Laurels, Crimson Laurels and Gold Laurels through migration `037_laurel_honors.sql`. Slots 9–10 remain reserved.
- PR #8 added the active count for the specific awarded Honor as an **Honor Insignia** field before **Total Honor** in the award announcement. Total Honor remains the count of all active honors.
- Migration `037_laurel_honors.sql` is why tests that still expect migration `036` as the latest migration now fail; update test expectations only after checking the current migration sequence.

### Current unfinished items and cautions

- Resolve the three CI baseline failures in section 7 without undoing approved Keshig display naming or Laurel migration history.
- Review the current Keshig card title output noted in section 7; it includes a duplicated `ZARTS` prefix in the observed test output.
- Root README Hunt count and scheduler wording remain stale and should be reconciled against current source.
- The agreed Absence/Comeback workflow remains unconfirmed on main; do not describe it as implemented until its commands, persistence and tests are verified.
- Verify Render deployment separately.
- Review the divergent `testing` branch's Hunt changes separately before deciding whether to integrate them.


## 16. Dedicated restricted audit reminder channel — 2027-01-03

**Owner authorization:** The owner authorized redirecting the monthly `audit_cleanup_reminder` from Gathering of Khans to the new dedicated channel.

- New destination channel ID: `1588964673594728720`.
- Intended access groups: Administrator role, Great Khan role, and the Zarts bot only.
- All other members/roles must have no channel visibility or thread-management access.
- Gathering of Khans remains unchanged and is no longer the reminder destination.
- The existing monthly reminder text, manual cleanup confirmation requirement, scheduler cadence, retry behaviour and private-thread membership reconciliation are preserved.

### Proposed implementation on `fix/restricted-audit-reminder-channel`

- Added `channels.auditReminder` configuration, using `AUDIT_REMINDER_CHANNEL_ID` when supplied and the approved channel ID as the default.
- Redirected `runAuditCleanupReminder` to `config.channels.auditReminder`.
- Changed the monthly idempotency setting key to include the destination channel ID. This is important because an existing setting for the former Gathering of Khans destination must not suppress the first reminder in the new channel during the same month.
- Removed the two old per-user thread-manager exceptions. The new channel guard allows only members with the configured Administrator or Great Khan role to have access.
- The guard checks both explicit channel permission overwrites and effective permissions for every cached non-bot member. It refuses to publish if any unauthorized role/member overwrite or any other cached member (excluding the Discord guild owner, whose platform-level owner access cannot be denied by channel overwrites) has View Channel, Manage Threads or Administrator permission.
- The bot must have View Channel, Send Messages, Create Private Threads, Send Messages in Threads and Manage Threads in the new channel.
- The thread recipient list is restricted to non-bot members holding the configured Administrator or Great Khan role, plus the bot. The guild owner is not explicitly added as a recipient.
- Updated `.env.example`, README configuration notes, and tests for channel configuration and access checks.

### Important platform limitation

Discord's guild owner has unavoidable server-owner access that cannot be removed with channel permission overwrites. The implementation does not explicitly add the guild owner to the reminder thread. The three intended access groups remain the configured Administrator role, Great Khan role and Zarts bot; server-owner access is a Discord platform-level exception.

### Release status

- PR #11 was merged into `main` as `22d19885c5259e33bd8f7a13061a32e85e049f03`.
- The merge to `main` triggered the configured Render auto-deploy workflow. Render's deployment status has not been independently verified.
- No Discord channel permissions were changed by the code work. The owner has stated that the new channel is configured for the three intended access groups; the runtime guard will verify effective member permissions when the reminder runs.
- Pull request [#11 — Move monthly audit reminder to restricted channel](https://github.com/edchidna/zarts/pull/11) is merged.
- CI run #959: JavaScript syntax passed; 128 tests passed and 3 failed (131 total). All newly added audit-reminder and channel-configuration tests passed. The three failures are the same pre-existing baseline failures recorded in section 7: the two stale migration `036` expectations and the Keshig approved-card title assertion.
- Post-merge main CI run #968 completed successfully: JavaScript syntax passed and all 132 tests passed (0 failed).
- The restricted reminder and corrected Keshig card titles are present on `main`. Treat Render runtime deployment as pending verification.


### Follow-up corrections — 2027-01-03

- Corrected Keshig review-card title composition: `createCard()` already adds the `ZARTS //` prefix, so Keshig-specific titles now supply only `KESHIG TRIAL` or `EBON KESHIG TRIAL`. The rendered titles are therefore `ZARTS // KESHIG TRIAL` and `ZARTS // EBON KESHIG TRIAL`, with no duplicate prefix.
- Updated the Keshig card regression assertion to require the exact single-prefix Keshig title and added Ebon Keshig title coverage.
- Updated the two stale migration test expectations from `036` to `037`, matching the existing Laurel Honors migration already on `main`. No migration or historical data was changed.
- CI run #963 is validating these corrections together with the restricted audit reminder changes. Do not merge until the run completes and its result is reviewed.

- Follow-up CI exposed one additional stale integration assertion once the migration sequence assertion was corrected: the Honor catalogue now contains eight entries after Laurel Honors migration `037`. Updated the integration test count from five to eight; this changes test expectations only, not honor data or migration behaviour. Recheck the full suite before merge.

- Final application/test validation: CI run #965 completed successfully on commit `6621f249af653a912fae5a553ebc6eb6a8339b6a`: JavaScript syntax passed and all 132 tests passed (0 failed). The only later branch commit before merge updates this development log; it does not change application code or tests.


### Merge confirmation — 2027-01-03

- Owner authorized the code changes and merge.
- PR #11 merged successfully using squash merge: `22d19885c5259e33bd8f7a13061a32e85e049f03`.
- Post-merge CI run #968 passed: 132 tests passed, 0 failed.
- Keshig review-card title now renders exactly `ZARTS // KESHIG TRIAL`; Ebon Keshig renders `ZARTS // EBON KESHIG TRIAL`.
- The monthly audit reminder now targets the restricted channel ID `1588964673594728720`.
- Merge to `main` triggered the configured Render auto-deploy workflow. No Render service status/health confirmation was available during this update, so do not claim runtime deployment has completed until independently checked.


## 17. Companion bot role exception for restricted audit reminder — 2027-01-03

**Owner authorization:** The owner approved adding the companion Discord bot's role as a narrow access exception in the dedicated audit reminder channel.

- Companion bot role ID: `1579886080914620480`.
- The role is exempted from the unauthorized channel-overwrite guard and from the effective-permission guard. This allows Discord's companion bot application to retain the channel permissions it needs.
- The exception is strictly an access exception. It is **not** added to the configured Administrator/Great Khan recipient roles.
- Reminder recipients remain non-bot guild members holding the configured Administrator or Great Khan role, plus the Zarts bot itself as a private-thread member.
- All other unapproved roles and members continue to be rejected if they receive View Channel, Manage Threads or Administrator access.
- Added regression coverage for the companion role exception and retained rejection coverage for unrelated role overwrites.
- Changes were committed directly to `main`, as explicitly requested; no feature branch or pull request was created.
- Commit sequence: application guard `fa2934a67f431adbad57a90628afc5e2c8329947`; initial test update `7bc2a5f7c957124f61ba8ad3c163b2fbe32eaffe`; strengthened test update `d4cca5f5dfa4de871f6c8f9d0632cf74227732e0`.
- GitHub Actions validation and Render deployment status must be checked separately before claiming the change is tested or live.


## 18. Audit reminder guard no longer restricts Manage Threads — 2027-01-03

**Owner authorization:** The owner explicitly authorized removing Manage Threads from the restricted audit-channel access guard.

- Removed `ManageThreads` from the unauthorized channel-overwrite checks and effective-member permission checks.
- The guard continues to reject unauthorized `ViewChannel` and `Administrator` access. Administrator and Great Khan remain the only authorized human reminder roles, with the existing companion bot role exception.
- The Zarts bot's own required-permission validation still requires `ManageThreads`, because the bot needs it to create and manage the private reminder thread. This does not grant or authorize that permission for other members.
- Updated regression tests so Manage Threads-only member permissions and role overwrites do not block the reminder, while unauthorized channel visibility remains rejected.
- Implementation and test validation status: recorded in the commit/CI result following this entry. Render deployment must be verified separately; a push to `main` can trigger auto-deployment but does not prove the service is live.
