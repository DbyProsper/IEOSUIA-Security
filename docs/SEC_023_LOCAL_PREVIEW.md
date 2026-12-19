# SEC-023 · Missed patrol and late patrol escalation

Codex implemented and tested this local checkpoint on DELL on 19 December 2026. [SEC-023](PROJECT_FEATURE_INVENTORY.md#sec-023-missed-patrol-and-late-patrol-escalation) follows SEC-022 and SEC-006. The original acceptance criterion is

> Missed SLA escalations trigger at defined thresholds with dedupe and acknowledged handover

## Test on DELL

Open [Patrol escalations](http://127.0.0.1:53368/#escalations/A) and select **Supervisor · A**. The server clock runs while the tab is closed. Skip any thresholds that have already passed.

1. Under **Demo controls**, choose **Advance to patrol due**. North perimeter should show **Overdue** and a five-minute grace period. For a failure scenario choose **Fail next notice** before escalation.
2. Select **Advance to escalation**. A scheduled run shows **Missed patrol**. Refresh and check there is only one **Escalation opened** entry. Expand **Delivery details**. On failure, check the supervisor notice and select **Retry notice**. For a timeout, advance to the acknowledgement deadline.
3. Select **Operator 1 · A** and **Acknowledge escalation**. Enter a handover note and choose **Request handover**. Operator 1 still owns the case.
4. Select **Operator 2 · A**, check the note and **Accept handover**. Ownership changes now. Enter a resolution note, **Resolve escalation** and refresh. The history and original patrol status remain visible.
5. **Supervisor · B** shows the tested late Warehouse circuit. The current demo has one verified checkpoint and an accepted handover to Operator 2. To reproduce a late case on a fresh shift, use [Patrol execution](http://127.0.0.1:53368/#runs) on this port. Follow the [SEC-022 steps](SEC_022_LOCAL_PREVIEW.md) for clock-in and start, leave the patrol in progress, then switch to its supervisor and open **Patrol escalations →**.

After stopping this preview, start a fresh in-memory shift from the repository root and reload.

```powershell
node backend/scripts/patrol-escalations-demo.mjs
```

## Decisions and boundaries

- Each company has one watched patrol. For this fixture the SEC-049 site assignments match SEC-022, with North perimeter in A and Warehouse circuit in B. The existing **SLA rules** view and the dedicated inbox share the same scoped `/api/preview/operations/automation-rules` handler, clock, rule versions, case and audit. Only this fixture enables SEC-023 commands.
- Demo v1 uses a scheduled due time 15 minutes after the next whole minute, five minutes of grace and five minutes for acknowledgement. These are test values. Jumps change the local site SLA clock, including other active rules at that site. Attendance and scans keep local time. The visible inbox polls every five seconds and displays SAST.
- The server checks before and after patrol changes and on timer and inbox reads. Each company, shift, site and patrol has one case pinned to its original version. A delayed check evaluates every elapsed threshold. The acknowledgement window starts at the escalation threshold. Repeated checks and later rule activation preserve the case.
- A scheduled or incomplete patrol counts as missed at escalation. An unfinished active patrol counts as late. Finishing in grace satisfies the watch. A supervisor can cancel the shift's scheduled patrol with a reason before escalation. This prevents start and removes it from unfinished work. The roster itself stays unchanged. A finish after escalation preserves the original breach.
- The supervisor uses the demo SLA manager role. The current operator can acknowledge, offer a handover after acknowledgement and resolve with a note. A supervisor may offer relief before acknowledgement. The receiving operator explicitly accepts responsibility. Losing relief coverage withdraws a pending request. Failed and unavailable attempts produce a supervisor notice and no successful delivery receipt. A local inbox receipt identifies a stored attempt. Acknowledgement has a separate actor and receipt.
- This is a synthetic, single-process web preview. Data resets on restart. No real messages, dispatch or location tracking. SEC-006 provider delivery and durable jobs, authenticated principals, MariaDB persistence, multi-worker recovery, native mobile verification, full roster cancellation and original runtime acceptance remain open.

## Verification

The first late-finish test used an expired scan ticket after a 32-minute clock jump. Requesting a current ticket fixed the test while preserving expiry checks. All ten focused tests passed with `node --test backend/scripts/patrol-escalations-preview.test.mjs`. All 387 passed with `node --test backend/scripts/*.test.mjs`. Coverage includes exact boundaries, delayed checks, concurrent reads, duplicate commands, changed keys, company and role restrictions, replacement rules, cancellation, early closure, late finish, failed delivery, unavailable targets, handover and resolution.

Codex exercised both companies and the operator and supervisor roles in the in-app browser. The first Warehouse circuit exercise covered a missed patrol, failure and retry, timeout, acceptance, resolution and reload. Layout checks at 375 and 1280 px showed no horizontal page overflow. After restarting the demo for the coverage change, Guard 31 clocked in and recorded one QR checkpoint. The late escalation retained that count. Failed delivery, retry, offer withdrawal, fresh acceptance and the link from supervisor review were verified. Company A stayed scheduled during testing.

The scoped PM helper was unavailable on DELL. The 11 December planning snapshot lists SEC-023 and SEC-023-SPEC, SEC-023-DATA, SEC-023-PERM, SEC-023-CORE, SEC-023-API, SEC-023-WEB, SEC-023-MOB, SEC-023-E2E and SEC-023-OPS as PROPOSED v1. Live status is unverified. No PM records changed. Independent review and formal acceptance remain pending.
