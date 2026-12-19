# SEC-034 supervisor site inspections

## 20 December 2026 · Site inspection checkpoint on DELL

Open [Northbank Exchange inspections](http://127.0.0.1:53379/#inspections/1). To start the preview when stopped, run `node backend/scripts/site-inspections-demo.mjs` from the repository root. Use one instance and fictional details only.

1. Choose **Supervisor · A · North** and start the scheduled Post readiness visit. If the register is empty, choose **+ Schedule inspection**, keep today’s date and schedule the visit.
2. Mark two checks **Pass** and one **Finding**. Enter the observation and corrective action. Attach demo photo and GPS references, save the draft and reload. Submit and check that the locked checklist scores 67%.
3. As **Operations manager · A**, enter a review note, check the due date and select **Review and assign actions**. Each finding goes to the inspecting supervisor.
4. As the original supervisor, describe the work and choose **Report fix**. Switch back to the manager, enter a verification note and choose **Verify action**. Verify all findings to reach Remediated. Check the original score and inspection history.
5. Try the review, open action and overdue filters. Switch to **Supervisor · B · North**. Westgate Logistics should show only its own visits.

The preview uses the existing staffing grants for the three demo sites across two companies. The server snapshots approved questions at scheduling and calculates the equally weighted score rounded to the nearest percent. The separate fix report before manager verification is a preview choice to prevent supervisor self-certification. Open actions become overdue the day after the due date in SAST, including reported fixes awaiting verification. A visit without findings ends at Reviewed.

Each site has a single-writer JSONL journal under `.local/`. Saved versions, simulated evidence references, history and duplicate request receipts survive restart. Refresh after restart before sending a new request. Limits are 50 visits and 4 MiB per site, with 2,000 saved commands across the inspection register. Preserve damaged journals for investigation.

Codex implemented and tested this on DELL. All 447 backend script tests passed, including 12 inspection tests covering site isolation, checklist changes, draft recovery, duplicate submission, overdue actions, verification and damaged journals. The in-app browser blocked a blank submission, recovered a draft on reload, showed a 67% submission and retained that score through seven history entries on INS-A-1-001. The phone-width check used a 375 px browser viewport. A browser wait initially matched a hidden site option. The visible register confirmed the correct site.

Roles and evidence are simulated. No camera or GPS was accessed. Authenticated access, evidence custody, MariaDB storage and rollback, native mobile testing and independent review remain open. The scoped Project Manager helper was unavailable on DELL. No PM records changed and live status remains unverified.

## Earlier in-memory preview

DELL, 15 December 2026. Codex implemented and tested the local SEC-034-WEB preview. Independent review remains pending. The scoped Project Manager helper was unavailable. The 11 December planning snapshot shows PROPOSED v1 for WEB. Current workflow remains unverified and no PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-034-supervisor-site-inspections) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-034--supervisor-site-inspections) identify F3 Operations, medium risk, with SEC-009 and SEC-011 as predecessors. Original acceptance remains open.

> Inspection checklist, evidence, scores and remediation are persisted with correct site scope

### Try the training shift

Open [Site inspections](http://127.0.0.1:53328/#inspections). When the port is free, run `node backend/scripts/inspections-demo.mjs` from the repository root. Restarting loses the in-memory shift.

1. At Northbank Exchange, Supervisor 01 starts INS-002. Try submitting a blank form. It should remain in progress.
2. Mark two checks Pass and one Finding. Enter the observation and proposed fix. Attach the simulated photo and GPS references. Save draft, reload, check the details and submit. Expect 67% and Submitted.
3. Switch Demo role to Operations manager. Record a review note and due date, then choose Review and assign actions. Enter a verification note and choose Verify action. Check Remediated, the original score and the history.
4. Select INS-001 to inspect an overdue action. Switch to Supervisor 02 and schedule a Site records visit at Alder Business Park. The Northbank records should disappear.
5. A site's detail page also links to its inspection register. Only saved work survives navigation. Refresh to see changes from another tab or a new SAST day.

### Preview decisions and limits

- The builder schedules one of two fictional approved templates for the selected supervisor. The server snapshots the version and ordered questions. Only that supervisor can start, save and submit. The demo manager reviews and verifies. These personas simulate separate rights within this page. They do not establish independent review or authenticate users.
- Equal weighting with nearest whole percentage is a preview choice. A submission requires all answers and a simulated evidence pair. No camera, files or location data are accessed. A manager review assigns each finding to the inspector with a common due date, overdue from the next SAST day. A clean review stays Reviewed. Verification of every finding moves a reviewed inspection to Remediated without rescoring.
- GET and POST under `/api/preview/operations/inspections/{siteNumber}` use fictional Company A, demo actor and site grants. POST checks origin, shift, idempotency key and record version. The server returns scoped snapshots of up to 50 visits per site. The UI shows six initially. The shift holds up to 2,000 commands.
- Real authorization, approved business rules, MariaDB persistence and rollback, evidence custody, authenticated web and native mobile tests and independent sign-off remain outstanding.

### Verification

`node --test backend/scripts/inspections-preview.test.mjs backend/scripts/event-stream-preview.test.mjs backend/scripts/operations-preview.test.mjs backend/scripts/communications-preview.test.mjs` passed 82 of 82, including seven SEC-034 tests. Syntax checks passed. The tests cover wrong-site and foreign actors, checklist revision changes, duplicate submission, draft recovery, evidence requirements, overdue boundaries, conflicting versions and multi-action closure.

In a separate temporary browser shift, Codex verified scheduling, draft reload, submission, manager review and action verification at desktop, 820 px tablet and 390 px phone widths across the workflow. Role changes initially lost keyboard focus. After correction, role focus, Tab and Enter start, and focused incomplete-submission feedback passed. The automated suite passed again.
