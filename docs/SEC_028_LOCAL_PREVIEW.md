# SEC-028 incident investigations and action tracking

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
