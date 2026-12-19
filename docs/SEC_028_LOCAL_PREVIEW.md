# SEC-028 incident investigations and action tracking

## Site incident checkpoint on DELL, 19 December 2026

Run `node backend/scripts/incident-desk-demo.mjs --investigations` from the repository root. Open [INC-1001](http://127.0.0.1:53373/#investigations/INC-1001). This local process starts its own fictional SEC-026 incidents, SEC-027 evidence and SEC-028 investigations. Previous preview processes keep their own data. Restarting clears this session.

1. Select **Supervisor · A** in **Demo user**. Open the door alarm and choose **Complete action**. Select **EV-1002 · Gate camera sample**, add a fictional closure note and save. The quarantined sample is excluded. Check **Evidence & custody** for the action link and matching event history.
2. Choose **Submit for review**. Enter a conclusion and declare whether a witness statement was included. In the demo, including one requires an explicit consent confirmation. Never enter actual witness information.
3. Switch to **Operations manager · A**. Review the findings and evidence, then **Verify and close** or **Return for changes**. A change to the incident since submission requires a return and resubmission.
4. Before the incident itself closes, reopen the investigation with a reason. Switch to the assigned supervisor and reopen an action with a reason. Inspect **Investigation history** and **Submitted evidence**. In the [follow-up report](http://127.0.0.1:53373/#investigations/report), filter by owner and **Reopened**.

The existing preview convention makes every action mandatory and requires at least one action for an assigned investigation. The supervisor creates actions for either site role. Only the selected owner can complete one. The server checks the evidence against the same incident, verifies its bytes and links the closure to the custody record. SAST service dates determine deadlines. An incident may be resolved during follow-up. Witnessed incident closure requires any assigned investigation to be verified and closed. Closed incidents lock further investigation changes.

Codex implemented and tested this local preview on DELL. The five focused tests cover site and role scope, multiple owners, unrelated and quarantined evidence, conflicting changes, replay, consent, stale review, incident closure and retained history. The first cross-incident test used the first case's gallery for both attachments and failed. Its corrected fixture checks the second incident ID in the custody event before testing rejection.

In-app browser checks on INC-1002 covered assignment, action creation, attachment, completion, missing consent, submission, verification, both reopening reasons, reload, the custody link and filtered report. An initial browser attachment timed out. A fresh in-app tab worked. Duplicate controls and the conditional consent display were corrected and rechecked. Desktop and 375-pixel layouts were checked. The mobile check covers responsive web only.

The demo uses selectable identities and in-memory history. The consent declaration simulates an attestation. Durable storage, authenticated separation of duties, actual witness consent handling, mobile client acceptance and original runtime acceptance remain open. The configured local PM helper was unavailable. Live PM state and independent review remain unverified. No PM records were changed.

Final verification on DELL passed all 416 tests with `node --test backend/scripts/*.test.mjs`. All changed JavaScript modules passed syntax checks.

## Earlier control room examples

DELL, 14 December 2026. Codex implemented and tested this checkpoint in the DELL Security interface chat. The configured scoped Project Manager helper was unavailable. No PM update, dispatch or independent review took place.

## Requirements and scope

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-028-incident-investigations-and-action-tracking) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-028--incident-investigations-and-action-tracking) identify SEC-026 as a predecessor. The original SEC-028 acceptance criterion remains open.

> Follow-up actions have owner, due date and closure evidence; reopening is audited

Open **Investigations** in the local operations preview. The queue shows the earliest open action deadline in South African time. Each investigation links to the incident and evidence. Resolving the incident leaves its outstanding follow-ups visible.

## Demo decisions and walkthrough

1. As **Operations manager**, open INC-001 and assign **Supervisor 01** with **Start investigation**.
2. Add a follow-up with an owner and due date. Close it with fictional evidence. This preview requires at least one follow-up and treats every follow-up on the case as mandatory. The existing follow-up editor uses the Operations desk identity.
3. Switch **Demo user** to **Supervisor 01**. Enter a conclusion and **Submit for review**. The server captures a snapshot of the actions and closure evidence. Follow-up edits are locked during review and after closure.
4. Switch to **Operations manager**. Review the submitted evidence, tick the confirmation and choose **Verify and close**. A manager can also return a submission for changes with a reason. A case change after submission requires a return and fresh submission.
5. Reopen with a reason. Inspect the actor, time, reason and earlier submission in history. Reopening a follow-up leaves the submitted evidence snapshot intact.

Demo identities are selectable by the user. Conclusions and history are limited to the manager and assigned supervisor in the preview API. The shared shift still exposes follow-ups and summary information. Each preview process holds its own synthetic records in memory until restart. Use fictional data only.

## Verification on DELL

- All 43 tests passed with `node --test backend/scripts/operations-preview.test.mjs`. Five new tests cover assignment conflicts, role separation, mandatory closure evidence, action locks, stale reviews, replay behavior and reopening with preserved snapshots. JavaScript syntax checks passed.
- A separate local shift was checked at desktop and 390-pixel widths. INC-001 went through assignment, follow-up closure, submission, verification and reopening. Supervisor 02 could not see the conclusion. A blank reopening reason was rejected. History survived reload. The reopened investigation appeared under **In progress** and its reopened action showed **Due today**.
- The first automated click on a repeated button label was ambiguous. Selecting the dialog button completed the step.

## Cross-case follow-up report

Codex added and tested the SEC-028-WEB follow-up report on DELL on 14 December 2026. To start the separate populated demo from the repository root, run `node backend/scripts/investigation-report-demo.mjs` with port 53322 free. Open [Follow-up report](http://127.0.0.1:53322/#investigations/report) from Investigations or Follow-ups. This shift is separate from the earlier port 53321 demo.

The local read-only report endpoint returns a timestamped action snapshot. The demo manager sees all incident actions, including unassigned cases. Supervisors see actions on investigations assigned to them. This rule applies to the report endpoint. The operations desk still has its shared follow-up list. The report excludes investigation conclusions. It counts each incident and action ID pair once and displays earlier closure evidence and reopening reasons in **Action history**.

Site, owner and status filters narrow both the totals and the list. **Reopened** shows actions currently reopened. **Open on resolved incidents** highlights outstanding work even after incident resolution. **Refresh report** takes another snapshot. Print styling includes the filters, user, timestamp and current action details and excludes expandable history.

All 46 local preview tests passed, including three new tests for report scope, action histories and SAST deadline ordering on resolved cases. The browser checks covered a four-action demo, both supervisors, combined filters, no matches, clearing filters, reopening history, refresh and navigation back from a case. Desktop and 390-pixel layouts were checked. Print output was not verified. No independent review or PM change took place.

## Remaining acceptance work

Authenticated roles, tenant and site isolation, durable audit storage, witness consent and mobile client coverage remain open. The manager and supervisor walkthrough simulates the workflow. Independent review and original runtime acceptance are outstanding.
