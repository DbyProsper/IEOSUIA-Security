# SEC-015 · Shift scheduling and conflict detection

Codex implemented and tested this local Workforce preview on DELL on 17 December 2026. [SEC-015](PROJECT_FEATURE_INVENTORY.md#sec-015-shift-scheduling-and-conflict-detection) uses SEC-014 effective requirements. The original acceptance criterion is unchanged.

> Overlapping guard shifts and double-booked posts are refused or explicitly approved with audit

## Test on DELL

Open [Shift schedule](http://127.0.0.1:53360/#schedule) in the in-app browser. Use **Post staffing →** in this instance to change requirements. Other preview ports have separate in-memory data. Restarting resets all demo changes. To start again from the repository root after this process stops, run

```powershell
node -e "import('./backend/scripts/operations-preview.mjs').then(m=>m.startOperationsPreview(53360))"
```

1. Use **Operations manager · A**, **Northbank Exchange** and tomorrow's date. Drag Guard 11 onto Main gate or choose **Assign guard**. Main gate is covered. Expand **Unavailable guards** at Service gate to see Guard 12's expired licence.
2. Choose **Propose roster**. Try **Approve & publish** with a blank reason. Enter a synthetic **Coverage exception reason** and publish. Check **Published** for version 1, the remaining shortage and the reason.
3. Switch **Demo profile** to **Guard 11 · A · My shifts**. Check the post, hours and version in the personal inbox. Return to the manager profile to see **Change history**.
4. To check a conflict, use **Post staffing →** to add a Patrol requirement at Service gate for the same daytime window on a future date. Activate it with the shortage acknowledgement and return via **Shift schedule →**. Assign Guard 11 at Main gate on that date. Check the other Patrol requirement for the overlapping shift exclusion. Remove the assignment and verify availability returns.
5. To test concurrent edits, open the same site and draft in two tabs. Save in one and try to save from the old view. Refresh the stale tab to see the accepted assignment.

## Preview decisions and limits

- The `/api/preview/operations/schedule` handler uses simulated manager, supervisor and guard profiles. Managers and supervisors can plan and propose in their scope. Managers publish. Guards see their own published changes and withdrawals. No external messages are sent.
- A roster covers one site and start date within a rolling 14-day SAST calendar. Editing closes at the earliest start. End times are exclusive, so adjacent shifts are allowed. Overnight assignments reserve time into the next date. In progress and Complete reflect elapsed time only. Attendance and daylight-saving zones remain outside this preview.
- Each effective post, window and skill has exactly the minimum number of positions. Duplicate bookings, overlaps and ineligible assignments are blocked. Other drafts and proposals reserve guard time. Revising keeps the previous publication active until the next version is published. Initial proposals require at least one assignment. A manager must record a reason for remaining gaps or withdrawal. Gaps stay visible.
- Commands check scope, versions and idempotency keys. A changed proposal must return to draft. Receipts store before and after assignments, actor, time and reasons. Original publications stay available separately from current eligibility checks. Each site and day has a 150-change demo limit.
- The SEC-039 leave register uses published company A schedules for linked demo guards and sample shifts for dates without a publication. Company B has no linked leave register. Refresh after staffing, licence, employment or leave changes. The guard selector uses seeded profiles.
- Production still needs authenticated permissions, durable MariaDB storage and audit, mobile delivery, real operational integration and acceptance.

## Verification and review

Codex ran `node --test backend/scripts/schedule-preview.test.mjs` and `node --test backend/scripts/*.test.mjs`. All 10 focused tests and all 320 regression tests passed. Coverage includes simultaneous edits, replay, stale proposals, duplicate positions, overlapping shifts, overnight boundaries, approved leave, role restrictions, revisions and withdrawals.

In the in-app browser, Codex verified Northbank's licence exclusion. At Westgate a supervisor dragged Guard 31 to Main gate and proposed the roster. A blank exception reason prevented publication. A manager published version 1 with a gap, then filled Service gate with Guard 32 and published version 2. Both guard notices and the original reason were visible in their respective views. A separate draft confirmed the selector, removal and named history entry. Company A was left ready to test.

The scoped PM helper was unavailable on DELL. The 11 December snapshot lists SEC-015 and SEC-015-SPEC, SEC-015-DATA, SEC-015-PERM, SEC-015-CORE, SEC-015-API, SEC-015-WEB, SEC-015-MOB, SEC-015-E2E and SEC-015-OPS as PROPOSED v1. Live PM status is unverified. No PM records changed. Independent review and original acceptance remain pending.
