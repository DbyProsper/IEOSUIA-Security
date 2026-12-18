# SEC-019 · Timesheets and payroll export handoff

Codex implemented and tested this Workforce preview on DELL on 18 December 2026. [SEC-019](PROJECT_FEATURE_INVENTORY.md#sec-019-timesheets-and-payroll-export-handoff) follows SEC-018. Original acceptance follows.

> Approved timesheet totals reconcile to source shifts and attendance; export never runs payroll itself

## Test on DELL

Open [Timesheets](http://127.0.0.1:53364/#timesheets). This demo has its own synthetic records. Changes in the earlier preview on port 53363 stay there.

1. As **HR · A**, compare Guard 11’s published 18:00–06:00 shift with corrected attendance from 21:00 to 04:15. Expand **Source records** to see the assignment, two clock events and applied adjustment. **Corrections →** opens the underlying queue. Return via **Open timesheets →**.
2. Enter **45** under **Overtime minutes**. Check that 06:30 regular plus 00:45 overtime equals 07:15 worked, then choose **Mark reviewed**. Leaving the screen before review discards draft inputs.
3. Switch **Demo profile** to **Finance · A**. Choose **Approve timesheet**. To rehearse a return first, use **Send back for changes**, enter a fictional reason and select **Return to HR**. HR must enter the split again and review it before Finance can approve.
4. Choose **Create payroll export**, then **Download hours JSON**. Compare the batch ID with the receipt. Downloading again reuses the batch. **Review history** shows who acted and the totals at each step.

To recreate the demo after shutdown, run `node backend/scripts/timesheets-demo.mjs` in the repository root. Restarting resets both companies, including their receipts. Company B starts with 07:00 of recorded attendance and no correction.

## Scope and decisions

- For this preview each guard has one sheet per Monday–Sunday week in SAST. An overnight shift belongs entirely to its published start date. The payroll period, boundary treatment and overtime policy still require confirmation.
- The local `/api/preview/operations/timesheets` route joins published assignments to SEC-018 effective intervals and source IDs. Missing, duplicate, mismatched, overlapping or unresolved records block review. Scheduled time is shown separately. Worked time uses exact elapsed milliseconds. HR assigns whole overtime minutes from each interval and the remainder stays regular.
- Finance can return a review with a reason or approve it. Source changes invalidate the current decision and require fresh review. History retains the earlier review. A new batch after amendment references the batch it replaces. An already downloaded copy cannot be recalled.
- The Finance-only `/api/preview/operations/payroll-exports` route creates a local JSON batch and serves the current file. The server checks actor, company, preview, source version and command keys. The browser checks the SHA-256 digest before download. The file includes source references and approved hours. It excludes GPS samples, names, correction reasons and pay rates. No payroll calculation, transmission or payment occurs.
- Selectable profiles simulate roles. Durable storage, production authentication, the receiving system’s file contract and original runtime acceptance remain outstanding.

## Verification and review

All eight tests passed with `node --test backend/scripts/timesheets-preview.test.mjs`. They cover Sunday overnight work, double counting, missing attendance, role and company restrictions, revocation, returns, concurrent duplicate receipts, file integrity, amendments and conflicting records. All 357 tests passed with `node --test backend/scripts/*.test.mjs`. The ten changed JavaScript modules passed syntax checks.

In the in-app browser Codex checked Company A’s corrected interval, source links and 45-minute split. Company B stayed in Draft when given 421 minutes against 420 worked. HR reviewed 60 minutes, Finance returned it with a reason, HR revised it to 30 minutes and Finance approved and exported. The browser verified the checksum and completed the download event. The history showed all five events. Company A was left in Draft after reload.

The scoped PM helper was unavailable on DELL. The 11 December snapshot lists SEC-019 and SEC-019-SPEC, SEC-019-DATA, SEC-019-PERM, SEC-019-CORE, SEC-019-API, SEC-019-WEB, SEC-019-INT, SEC-019-E2E and SEC-019-OPS as PROPOSED v1. Live status is unverified. No PM records changed. Codex exercised both demo roles. Independent review and formal acceptance remain pending.
