# SEC-030 live alert queue and acknowledgments

DELL, 14 December 2026. Codex implemented and tested this synthetic SEC-030-WEB preview in the DELL Security interface chat. The scoped PM helper was missing. No current PM state was verified, no PM record was changed and no independent review took place.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-030-live-alert-queue-and-acknowledgments) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-030--live-alert-queue-and-acknowledgments) identify F3 Control room, critical risk, with SEC-023, SEC-026 and SEC-029 as predecessors. Original acceptance remains open.

> Multiple operators cannot silently close the same alert; ack/reassignment audit is atomic

## Try the local shift

Open [Alert queue](http://127.0.0.1:53324/#alerts) in two tabs on DELL. The port 53323 drill runs a different shift. To restart this preview when port 53324 is free, run the following from the repository root.

```powershell
node --input-type=module -e "import {startOperationsPreview} from './backend/scripts/operations-preview.mjs'; await startOperationsPreview(53324)"
```

1. Claim an alert as Operator 01. Acknowledge it and add a fictional note. Check **Mine** and the alert history.
2. Enable **Simulate offline** in that tab. In the second tab choose Supervisor 01, select the same alert and reassign it with a reason.
3. Reconnect the first tab. Operator 01 should see the new owner and lose the action controls. Switch to Operator 02 and acknowledge again.
4. Add a reason to escalate. Enter a fresh reason to resolve. As Supervisor 01, find it in **Resolved** and reopen it. The original timestamps and prior owners stay in history.
5. Log a fictional incident or escalate an SOS drill on the same port. The open queue updates in severity order, oldest first within each priority. The selected alert remains in focus when a new alert arrives.

## Preview choices and limits

- The UI polls the local API every three seconds. It pauses writes while offline or after a conflict. An unconfirmed command can be retried with the original key while the view stays mounted. Unsaved notes can be discarded on a version change.
- Two selectable operators and one supervisor share one fictional company. Only the owner can acknowledge, add notes, escalate or resolve. Escalation is optional. Reassignment requires a new acknowledgement. A supervisor can reopen a resolved alert for a new claim.
- The existing checkpoint reader alert and escalated training drills feed site handovers. Incident intake alerts capture the source priority at intake and link to the original case. The case itself appears in handover. Queue notes stay in the queue. Alert actions do not change source records or trigger dispatch or messaging.
- A single in-memory Node process checks versions, records each event with before and after state, and stores matching retry receipts without yielding between checks and updates. Restart clears the shift. The preview limits successful commands to 2,000 per shift.

## Verification and open work

All 55 tests passed with `node --test backend/scripts/operations-preview.test.mjs`. Five SEC-030 tests cover competing claims and closures, offline reassignment, preserved history, retry identity, reopening, unrecognized operator and invalid input rejection, severity order, intake deduplication and site briefing projection. The first intake test used the wrong server origin and received 403. The corrected test uses its own isolated shift. JavaScript syntax checks passed.

Two local tabs demonstrated automatic updates, acknowledgement, notes, offline lockout, reassignment, escalation, resolution, reopening and incident and SOS intake. Desktop and 390-pixel layouts were checked. The first new incident link showed an unavailable case because the other tab had stale shift data. Refreshing the shift on navigation fixed the second walkthrough.

Production acceptance still needs authenticated tenant and site isolation with separate companies, durable MariaDB transaction and rollback tests, multi-process races, network loss and restart recovery, scoped event delivery, operational policy approval and independent review. The unknown company operator test exercises the demo allowlist only.
