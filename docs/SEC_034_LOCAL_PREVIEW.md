# SEC-034 supervisor site inspections

DELL, 15 December 2026. Codex implemented and tested the local SEC-034-WEB preview. Independent review remains pending. The scoped Project Manager helper was unavailable. The 11 December planning snapshot shows PROPOSED v1 for WEB. Current workflow remains unverified and no PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-034-supervisor-site-inspections) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-034--supervisor-site-inspections) identify F3 Operations, medium risk, with SEC-009 and SEC-011 as predecessors. Original acceptance remains open.

> Inspection checklist, evidence, scores and remediation are persisted with correct site scope

## Try the training shift

Open [Site inspections](http://127.0.0.1:53328/#inspections). When the port is free, run `node backend/scripts/inspections-demo.mjs` from the repository root. Restarting loses the in-memory shift.

1. At Northbank Exchange, Supervisor 01 starts INS-002. Try submitting a blank form. It should remain in progress.
2. Mark two checks Pass and one Finding. Enter the observation and proposed fix. Attach the simulated photo and GPS references. Save draft, reload, check the details and submit. Expect 67% and Submitted.
3. Switch Demo role to Operations manager. Record a review note and due date, then choose Review and assign actions. Enter a verification note and choose Verify action. Check Remediated, the original score and the history.
4. Select INS-001 to inspect an overdue action. Switch to Supervisor 02 and schedule a Site records visit at Alder Business Park. The Northbank records should disappear.
5. A site's detail page also links to its inspection register. Only saved work survives navigation. Refresh to see changes from another tab or a new SAST day.

## Preview decisions and limits

- The builder schedules one of two fictional approved templates for the selected supervisor. The server snapshots the version and ordered questions. Only that supervisor can start, save and submit. The demo manager reviews and verifies. These personas simulate separate rights within this page. They do not establish independent review or authenticate users.
- Equal weighting with nearest whole percentage is a preview choice. A submission requires all answers and a simulated evidence pair. No camera, files or location data are accessed. A manager review assigns each finding to the inspector with a common due date, overdue from the next SAST day. A clean review stays Reviewed. Verification of every finding moves a reviewed inspection to Remediated without rescoring.
- GET and POST under `/api/preview/operations/inspections/{siteNumber}` use fictional Company A, demo actor and site grants. POST checks origin, shift, idempotency key and record version. The server returns scoped snapshots of up to 50 visits per site. The UI shows six initially. The shift holds up to 2,000 commands.
- Real authorization, approved business rules, MariaDB persistence and rollback, evidence custody, authenticated web and native mobile tests and independent sign-off remain outstanding.

## Verification

`node --test backend/scripts/inspections-preview.test.mjs backend/scripts/event-stream-preview.test.mjs backend/scripts/operations-preview.test.mjs backend/scripts/communications-preview.test.mjs` passed 82 of 82, including seven SEC-034 tests. Syntax checks passed. The tests cover wrong-site and foreign actors, checklist revision changes, duplicate submission, draft recovery, evidence requirements, overdue boundaries, conflicting versions and multi-action closure.

In a separate temporary browser shift, Codex verified scheduling, draft reload, submission, manager review and action verification at desktop, 820 px tablet and 390 px phone widths across the workflow. Role changes initially lost keyboard focus. After correction, role focus, Tab and Enter start, and focused incomplete-submission feedback passed. The automated suite passed again.
