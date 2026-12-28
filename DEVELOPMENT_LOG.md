# Zarts Development Log and Agreed Requirements

Last reviewed: 2026-12-28  
Repository: `edchidna/zarts`  
Audit baseline: `main` at `1df7a1769ef2620a61ae7305333da9559ee0943e`  
Keshig work: draft PR [#4 — Add Ebon and Golden Keshig Trials](https://github.com/edchidna/zarts/pull/4), branch `feature/keshig-trials`.

This file is the working record of agreed behaviour, implementation status, verified discrepancies, and decisions that must not be silently changed. Update it when a requirement is approved, implemented, tested, or deliberately rejected. Do not treat a code change or a test expectation as approval to change a Chapter rule.

## 1. Project and release rules

- Zarts is one bot/application with separate test and live app/database configurations.
- Discord roles are the source of truth for a member's current rank and affiliation. Database progression records support history and workflows, but must not override the current Discord role display.
- The live Render service deploys from `main`. A commit or merge to `main` can therefore trigger a live deployment.
- Keep feature work off `main`. Use a reviewable branch and CI first.
- Do not merge PR #4 or deploy Keshig until the outstanding CI failures below have been investigated and resolved or explicitly accepted by the project owner.
- Never claim a deployment, background task, or test has completed unless the corresponding result has been observed.
- Prefer read-only inspection and GitHub Actions for validation. Do not run untrusted local scripts or use live credentials for testing.
- Do not change live database records or run migrations against the live database as part of ordinary code inspection.

## 2. Feature inventory — current code on main

This is a source-code audit, not a claim that every Discord workflow has been manually tested in the live server.

| Area | What the current code contains | Audit notes |
|---|---|---|
| AAR submission | Operations, Stratagems, Siege and PVP forms; up to two additional Brotherhood Members; evidence uploads; persisted submissions and review references. | The AAR panel also links users to Hunts. |
| AAR scoring | Operations: Substantial 1, Ruthless 2, Lethal 3, Absolute 4. Stratagems: Substantial 4, Absolute 5. Siege: 3/4 per completed five-wave group for Substantial/Absolute. PVP: Victory 3, Defeat 1. Gene Seed +1; Armoury Data +0.5 each; Brotherhood bonus +1 for more than one participant. | Double AAR doubles base plus resource bonuses, not the Brotherhood bonus. |
| AAR review | Reaction-based approve/reject; participant self-review blocked; transactional point/resource awards; review card updated with decision and point totals. | CI includes a self-review-related integration failure; see section 7. |
| Hunts | Catalogue-driven challenge forms using Operations, Stratagems, Siege or PVP; evidence; review reactions; duplicate/safety flags; reward-role reconciliation and manual discrepancy resolution. | The current catalogue contains more than the seven Hunts described in the older root README. Do not assume the README's count is current. |
| Neophyte Trials | Single-button panel; Trial Completers, Trial Selection, Brotherhood Members and evidence; distinct completer/participant rules; progression and graduation/decree workflow. | Modal serialization currently fails in CI. The approved Neophyte review-authority rule also needs reconciliation between code, test and README. |
| Advanced Trials | Veteran, Bladeguard Veteran and Sternguard Veteran categories, plus Officer Trials. Eligibility, pending-completion claims, applicant progression and evidence are implemented. | Modal serialization currently fails in CI. |
| Officer Trials | Sergeant, Veteran Sergeant, Lieutenant and Khan selection; eligibility and category-specific review/progression. | Report cards now use specific trial titles (for example, SERGEANT TRIAL); one old test still expects the generic OFFICER TRIAL title. |
| Promotions | Main, Officer and Auxiliary promotions; permitted Brotherhood/affiliation selection; eligibility checks; role changes; promotion records, decrees and nickname updates. | Promotion decree wording is controlled by the approved template. Do not invent replacement wording. |
| Rank/member lifecycle | First-start role bootstrap, member join/departure handling, guild reconciliation, queued role actions and rank-role synchronization. | Current rank display must continue to follow Discord roles. |
| AAR Points | Officer-controlled add/deduct with a required reason and audit record; ledger-based balances. | Manual adjustments must not be confused with earned report points. |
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

**Status:** Implemented on branch `feature/keshig-trials`, draft PR #4 only. Not merged and not deployed.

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

- PR: [#4](https://github.com/edchidna/zarts/pull/4), draft/open.
- Branch: `feature/keshig-trials`.
- The implementation adds migrations `035_keshig_trials.sql` and `036_keshig_submission_drafts.sql`, a dedicated Keshig repository, staged selectors, eligibility checks, review handling, report-card progression and focused tests.
- Keshig-specific tests passed in the recorded PR CI run. JavaScript syntax check passed.
- Full PR test run: 117 passed, 5 failed.
- No merge to `main`; no Render deployment.
- Do not merge until the five baseline failures are investigated and the required CI gate is green, unless the owner explicitly authorizes a different release decision.

## 7. Verified CI failures on main and PR branch

The same five test names failed on the `main` push run for commit `1df7a1769ef2620a61ae7305333da9559ee0943e` (run `52271881298`) and on the Keshig PR run `52283746211`. These are baseline failures, not newly introduced Keshig test failures. They still need proper diagnosis; "baseline" does not mean harmless.

1. **Database/Neophyte self-review integration test** — `local libSQL migrations, AAR approval and member departure cleanup`. The failing assertion expects `approved`, but the repository returns `self_review`. The test calls the repository for a Neophyte submission with the submitter as reviewer but does not pass the explicit `allowNeophyteSelfReview: true` option. Reconcile the intended self-review exception between test, repository and event handler.
2. **Neophyte modal serialization** — `Neophyte panel uses one button and its modal matches the Servitor form`. The failure occurs during `ModalBuilder.toJSON()`, inside `LabelBuilder.toJSON()`; the form cannot serialize successfully under the pinned Discord.js/builders version. Inspect the specific invalid component/field contract before changing the form.
3. **Advanced/Officer modal serialization** — `Advanced and Officer Trial modals serialize with the agreed fields`. This also fails during `LabelBuilder.toJSON()` while serializing a trial modal. It likely shares the modal-builder issue with Neophyte; verify rather than assume.
4. **Officer review-card title assertion** — `all review categories build Servitor-style Components V2 cards with inline evidence galleries`. The test expects `OFFICER TRIAL`, while the current card correctly renders a specific title such as `SERGEANT TRIAL`. Decide whether the agreed display is category-generic or trial-specific, then align the test/documentation. The recent specific-title requirement should not be silently reverted.
5. **Neophyte review permission mismatch** — `Honor and AAR review permissions follow the approved Chapter hierarchy`. The assertion at test line 90 expects `canReviewNeophyteTrial(NCO)` to be false, while the current policy returns true because it uses the NCO threshold. The root README separately describes Neophyte review as High Officer, Administrator and Great Khan. This is a real policy/test/documentation conflict requiring owner-approved resolution; do not simply change the assertion or permission code.

The CI run IDs and failure list are recorded so future work can compare against the same baseline. The older PR description incorrectly summarised failure #1 as an AAR self-review expectation; the actual failing assertion is in the Neophyte Trial repository workflow.

## 8. Documentation and code discrepancies found in this audit

- Root README says there are seven Hunts; current `src/features/hunts/catalogue.js` contains additional approved challenges beyond that count. Update the README from the actual catalogue after confirming the current approved list.
- Root README describes pending AAR escalation as hourly. Current scheduler uses persisted due-time notification records and scheduler wakeups; `nextHourlyRun` is retained only as a compatibility helper. Correct the wording to match the actual implementation.
- Root README and current permission code/test disagree about Neophyte Trial review authority. Treat this as unresolved policy, not a documentation-only typo.
- The agreed Absence/Comeback workflow was not found in the current `src/index.js` registration or deployed slash-command list. Keep it marked pending until implemented and tested.
- Modal serialization failures mean the Neophyte and Advanced/Officer trial submission forms must not be described as CI-verified until fixed.
- The root README is a general overview, not a sufficient development decision log. This file is the detailed record; keep both aligned.

## 9. Audit follow-up order

1. Resolve the five baseline CI failures with tests that reflect approved behaviour.
2. Confirm the Neophyte Trial review-authority rule with the owner before changing permissions.
3. Fix modal serialization using the Discord.js 14.28.1-supported modal component structure; test all Neophyte, Advanced and Officer modal variants.
4. Preserve the specific trial-title requirement and update the stale generic-title assertion.
5. Reconcile the root README's Hunt count and scheduler wording against current code.
6. Confirm whether Absence/Comeback should be the next implementation item; do not claim it exists until registered, persisted and tested.
7. Re-run full CI on `main` baseline fixes and Keshig branch; only then seek approval to merge PR #4.
8. After any approved merge, verify the Render deployment separately. A GitHub merge is not proof that Render deployed successfully.

## 10. Change log

- 2026-12-28 — Initial source-code audit and agreed-requirements record created. Captures current feature inventory, Keshig decisions, PR #4 status, five confirmed baseline CI failures, and documentation/policy discrepancies. No application code, database, Render configuration or live service was changed.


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
- PR #4 remains open, draft and unmerged; base is `main` at `1df7a1769ef2620a61ae7305333da9559ee0943e`.
- A GitHub Actions run did execute for the latest commit: run `52287130396`, workflow run #930. The JavaScript syntax step passed; the test step failed. This supersedes the earlier note that no workflow run existed for the latest wording commit.
- The latest run's detailed test output was not available through the read-only result used for this audit. Do not claim a current failure count or assert that the earlier five failures all remain unchanged without retrieving that run's test output.
- The earlier verified baseline remains useful historical evidence: five test failures were present on both main and the earlier Keshig PR run. Their causes and the exact earlier run IDs are documented above. The Neophyte wording correction reduced the overlong Brotherhood Members description on the Keshig branch; its presence in the latest commit does not establish that the full test suite now passes.
- No application code was changed in this audit. No merge to main and no Render deployment occurred.

### Documentation status and audit boundary

- The repository README and older implementation plan contain historical setup and feature summaries. They are not a replacement for the owner's more recent approved decisions or this development log.
- The Hunt catalogue source currently contains 15 entries; the README's older seven-Hunt summary is stale documentation, not evidence that the running Hunt workflow should be changed.
- The scheduler source uses persisted due-time notification records and wakeups; older README wording that describes only hourly escalation is an outdated summary, not a request to change scheduler behaviour.
- This pass inspected the repository tree, current branch and PR state, configuration, startup/command registration, permissions, Trial and Keshig workflows, review cards, core AAR/Hunt repositories, rank/role synchronization, migration runner, Keshig migrations and focused tests. It is a targeted source audit, not a claim that every line of every file or live Discord/Turso behaviour was exhaustively tested.
- Continue using this log as the detailed project record. Keep the remaining work focused on Keshig implementation validation and the CI failures that block PR #4; do not turn historical documentation differences into unrelated feature work.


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

- PR #4 remains **open, draft and unmerged**.
- No merge to `main`.
- No Render deployment.
- The owner explicitly instructed that the PR must not be merged until they say to merge. This instruction takes precedence over any CI success or earlier release wording.
- Continue Keshig-specific validation and review; a green baseline CI run is not permission to mark the PR ready or merge it.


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
- PR #4 remains open, draft and unmerged. No merge to `main` and no Render deployment.



## 13. Keshig failure-recovery and edge-case review — 2026-12-28

Read-only review of the current Keshig submission, review, persistence and migration paths on `feature/keshig-trials`. No application code, tests, database, live Discord configuration, PR state or deployment was changed in this pass.

### Verified safeguards

- Submission creation writes the submission, participant/completer rows, pending-completer claims and evidence rows inside one database transaction. A failed insert should roll back the complete submission rather than leave partial participant or claim records.
- The pending-completer primary key prevents the same member from having overlapping pending work for the same Ebon Trial, or the same Golden map. Different Golden maps remain independently submittable.
- Review changes status using a conditional `UPDATE ... WHERE status = 'pending'` and checks `rowsAffected` before awarding progression. A second concurrent decision should therefore return `already_reviewed` rather than award again.
- Progression and audit writes are inside the same review transaction. Ebon award rows are unique per submission/member/type; Golden progress is unique per member/map. Ebon progress is capped in SQL at 5.
- Rejected submissions release pending-completer claims and do not award progression. Approved Ebon Defeats also release claims without progress.
- Draft lookup and update are bound to both the random token and the submitting Discord user, and expired drafts are excluded from reads/updates. Drafts have a 30-minute expiry.
- Review handler checks the configured Advanced Trial review channel, NCO+ authority and participant self-review before calling the repository. The database status guard remains the final duplicate-decision protection.

### Failure-recovery gaps requiring a focused follow-up

1. **Review card can remain visually pending after the database decision commits.**
   - In `processKeshigReview`, the database decision and progression transaction completes before the Discord card edit.
   - If `message.edit()` fails, the handler only logs the error and removes reactions. The database remains correctly approved/rejected, but the Discord card can still show Pending Review. There is no Keshig-specific repair/reconciliation path identified in the inspected handler/repository.
   - This does not appear to duplicate or lose the database award; it is a Discord presentation/recovery gap. A safe recovery design must render from the committed database state, not replay the award.

2. **A review message can be posted but become orphaned if linking it to the database fails.**
   - Submission flow sends the Discord review card, then calls `attachKeshigReviewMessage`.
   - If the send succeeds but the database link operation fails, the catch path calls `discardUnlinkedKeshigSubmission`, which can delete the still-unlinked pending database row and its related records. The already-posted Discord message is not deleted by that cleanup and cannot be found by the Keshig review lookup because it has no database message ID.
   - This is a narrow failure window, but it can leave a visible card that cannot be reviewed. Recovery should either remove the just-sent Discord message when linking fails, or preserve a recoverable submission state and reconcile it. Do not change the approved submission flow without owner review.

3. **Post-link evidence archival failure reports submission failure although the review card is already live.**
   - After the message is linked, the handler archives the uploaded attachments and updates their persisted metadata before adding review reactions and acknowledging success.
   - If attachment archival or metadata update fails, `discardUnlinkedKeshigSubmission` intentionally cannot delete the linked submission. The handler reports failure, while the linked pending card may remain without review reactions and the user may reasonably retry.
   - The failure path needs an explicit recoverable state/cleanup policy so the user-facing result matches whether a pending review card exists. Avoid deleting a linked submission or replaying it blindly.

### Test-coverage gaps identified

The current focused Keshig test covers individual progression, approval-only awards, Ebon cap, Golden duplicate-map handling, pending/rejected no-credit behaviour and basic draft create/read/update/delete. It does not currently demonstrate the following recovery properties:

- Concurrent approve/approve and approve/reject attempts produce exactly one committed decision, one audit event and at most one progression award.
- A transaction failure midway through submission creation leaves no submission, participant, pending-completer or evidence residue.
- A transaction failure during review rolls back status, progression, pending-claim deletion and audit together.
- A draft cannot be read or modified by another user, and an expired draft is rejected and eventually cleaned up.
- Duplicate pending Ebon claims and duplicate pending Golden same-map claims are rejected, while a different Golden map can be submitted.
- Discord send/link/archive/reaction failures leave either a cleanly removed message and submission or a clearly recoverable linked pending submission; no orphan review card.
- A failed Discord card edit after a committed decision can be reconciled from stored status/progression without applying the award twice.

These are coverage gaps from source/test inspection, not evidence that each failure has occurred in the live bot.

### Recommended next validation order

1. Add isolated repository tests for concurrent decisions and transaction rollback using the existing in-memory database test setup.
2. Add draft ownership/expiry and pending-claim uniqueness tests.
3. Add interaction-handler tests for each Discord side-effect boundary: send, attach/link, evidence archive, reactions, and final acknowledgement.
4. Decide and document the recovery policy for orphaned messages and stale review cards before implementing any handler change.
5. Re-run the complete CI suite and record the exact run/commit. Keep PR #4 draft/open/unmerged and do not deploy.

### Release boundary

- This was a read-only source and test-coverage review; no application code or tests were modified.
- PR #4 remains open, draft and unmerged.
- `main` and the live Render service remain untouched.
- The findings above do not authorize changes to existing AAR, Hunt, Neophyte, Advanced or Officer Trial behaviour.
