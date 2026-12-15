# SEC-039 leave and availability management

DELL, 16 December 2026. Codex implemented and tested this local web preview. Independent review is pending. The scoped Project Manager helper was unavailable on DELL. The 11 December snapshot lists SEC-039-WEB as PROPOSED v1. Live workflow status remains unverified. No PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-039-leave-and-availability-management) and developer brief place SEC-039 in F4 Workforce at medium risk. The actors are guard, hr and operations_manager. SEC-015 is the scheduling prerequisite. Original acceptance remains open.

> Approved leave conflicts with shifts and does not silently remove coverage

## Try the training shift

Open [Leave & availability](http://127.0.0.1:53333/#leave). To start a fresh shift when the port is free, run `node backend/scripts/leave-demo.mjs` from the repository root. Restarting resets the in-memory example.

1. Start as Operations manager · North. Guard 11 already has approved leave. Guard 12 has requested leave for the same Northbank Exchange day shift. Check that one of two guards is available and that Approval impact predicts zero.
2. Tick the staffing review box and select Approve leave. Check the uncovered shift, both assigned guards and the leave calendar. Move to a different week. The conflict stays visible in the four-week summary. Expand Request history for the decision.
3. As Guard 11, choose the same dates to see an overlap warning. As Guard 13, submit a request for yesterday. As HR · North, check the retroactive warning and the overnight shift, then deny the request. Check that Guard 13 can see the outcome.
4. Switch to Operations manager · South to verify the empty branch. Refresh to see changes from other tabs or a new SAST day.

## Preview decisions

- A fixed four-week roster of fictional day and overnight shifts substitutes for SEC-015. Each assignment counts as one required guard. Any intersection with full-day leave in SAST flags that shift for review. The demo counts a guard only once per shift, even across two consecutive absences. It does not change attendance, assign replacements or contact staff.
- Guards request their own inclusive dates. HR and operations managers review their branch. Approval requires explicit review of affected shifts and past dates. Denial frees the dates. Approved leave appears as Active and then Completed as time passes. The original decision and timestamps remain in history.
- GET and POST under `/api/preview/operations/leave/{branch}` use demo actors and a branch revision to detect competing reviews. Writes bind the shift, SAST day and request key. Each branch supports 100 requests. Demo role switching is only for testing.
- Real scheduler integration, approved permission and leave policies, authenticated actors, persistent MariaDB transactions and audit, native mobile testing and independent acceptance remain outstanding.

## Verification

Two of the first 124 tests failed. Approval responses projected staffing from the pre-decision absence list, including for retroactive approvals. Codex corrected the response to read the updated rows. All 124 tests then passed, including nine SEC-039 cases covering coverage, lifecycle, past dates, overlaps, overnight shifts, access, concurrency, replay and invalid input. Six JavaScript syntax checks passed.

In a temporary shift Codex tested keyboard approval and result focus, immediate uncovered staffing, preserving assignments across week navigation, guard submission, retroactive HR review, denial, overlap refusal and an empty branch. Layouts were checked on desktop, at 820 px and at 390 px. The first phone layout clipped the manager role. Codex moved the roster label to a separate line and added inline overlap feedback.

At 390 px the recheck showed the full manager role. An overlapping submission kept both dates editable, identified LV-N001 inline and left the guard with zero pending requests.
