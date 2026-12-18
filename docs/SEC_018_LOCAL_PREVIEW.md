# SEC-018 · Attendance exception review and corrections

Codex implemented and tested this F2 Workforce preview on DELL on 18 December 2026. [SEC-018](PROJECT_FEATURE_INVENTORY.md#sec-018-attendance-exception-review-and-corrections) depends on SEC-017. Original acceptance follows.

> Corrections append reason and before/after audit records; raw clock event is preserved

## Test on DELL

Open [Attendance corrections](http://127.0.0.1:53363/#corrections). Use fictional reasons only.

1. As **Supervisor · A**, inspect Guard 11 at Northbank Exchange. Compare the missing effective clock-out with the **Outside zone** attempt under **Original clock evidence**.
2. Keep the suggested times or change them within the elapsed shift. Enter a correction reason and choose **Submit for HR review**. The effective clock-out stays missing.
3. Switch **Demo profile** to **HR · A**. Compare times and evidence, enter a decision reason and choose **Approve and apply**. Confirm the corrected duration and the three entries under **Correction history**. Alternatively reject, check the reason and resubmit as the supervisor.
4. Follow **Attendance →**. The shift should be complete after approval. The original flag and recorded times remain visible.
5. As **HR · B** in Corrections, compare Guard 31’s approved 16:00–17:15 interval with the later rejected proposal. The timesheet source remains 75 minutes.

To recreate the preview after shutdown, run the following in the repository root.

```powershell
node -e "import('./backend/scripts/attendance-demo.mjs').then(m=>m.startAttendanceDemo(53363))"
```

Restart clears the in-memory records. The demo launcher publishes one shift per company. In [Attendance](http://127.0.0.1:53363/#attendance), choose a guard, allow simulated readings for the duty, clock in at the gate, select **Outside zone** and clock out. Switch to the matching supervisor and open **Review attendance corrections →**.

## Scope and decisions

- The local `/api/preview/operations/attendance-exceptions` endpoint groups SEC-017 events by published assignment. The queue includes flagged shifts, missing clock-outs after cutoff and recorded shifts for retroactive corrections. A supervisor’s SEC-017 note alone grants no attendance credit. The evidence panel excludes location samples.
- The preview assigns proposals to the site supervisor and approval or rejection to a distinct company HR profile. Both must supply reasons. A proposal requires a clock-out attempt or the end of the shift, a changed complete interval within the original scheduled window, positive duration and no future time. SAST is used throughout.
- Each command checks company, site, assignment, preview ID and version. A new clock event or review note makes a pending request stale. HR can reject it and a supervisor can resubmit. Duplicate commands with the same key return their original receipt. A stale or competing decision cannot apply twice.
- The journal links each proposal to its raw event IDs and records before and proposed times, reason, actor and time. Approval and application append together. Rejection leaves the effective pair intact. Only applied corrections close sessions or replace the earlier effective pair. The preview limits each assignment to 120 journal entries.
- HR can see a read-only timesheet input for a complete interval without a pending request. Duration uses integer milliseconds. SEC-019 timesheets and payroll export remain separate. No payroll file is created.
- This is a responsive web preview with synthetic data and selectable roles. Real authentication, durable transactional storage, native mobile integration, production access controls and original runtime acceptance remain outstanding.

## Verification and review

Codex ran `node --test backend/scripts/attendance-preview.test.mjs`. The first combined run passed 16 of 17. Rejecting a request after new evidence arrived incorrectly displayed Open. Recording the evidence version at decision time fixed the status. All 17 passed on rerun, including six SEC-018 tests. Coverage includes a corrected export input, foreign supervisor and HR denial, duplicate decisions, evidence changes, retroactive edits, missed cutoff and validation. Seven changed JavaScript files passed syntax checks. All 349 tests passed with `node --test backend/scripts/*.test.mjs`.

In the in-app browser Codex checked simulated clock events, company isolation, whitespace validation, rejection and resubmission, approval, the five-entry history, a 75-minute timesheet input and readback as guard and supervisor. After the final interface changes Codex reloaded, verified the active navigation link, confirmed Enter in the decision reason does not approve, rejected a subsequent change and checked that the earlier duration survived. The seven-entry history remains under Company B. Unchanged times were refused. Company A was left open with no correction history.

The private PM helper was unavailable on DELL. The 11 December historical snapshot lists SEC-018 and SEC-018-SPEC, SEC-018-DATA, SEC-018-PERM, SEC-018-CORE, SEC-018-API, SEC-018-WEB, SEC-018-MOB, SEC-018-E2E and SEC-018-OPS as PROPOSED v1. Live state is unverified. No PM records changed. The profile switches exercise the demo workflow only. Independent review and formal acceptance remain pending.
