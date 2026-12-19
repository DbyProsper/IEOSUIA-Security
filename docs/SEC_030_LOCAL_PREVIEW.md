# SEC-030 live alert queue and acknowledgments

## Site queues on DELL · 19 December 2026

Codex implemented and tested this local web and API checkpoint. The scoped Project Manager helper was unavailable on DELL. Current PM state could not be verified and no PM record changed. Independent review and original acceptance are pending. The inventory, brief and original criterion are linked below.

Open [Alert queue](http://127.0.0.1:53375/#alerts) in two tabs. To start a fresh preview when port 53375 is free, run `node backend/scripts/site-alerts-demo.mjs` from this checkout. Use fictional data only.

1. Select **Operator 1 · A**. Use **Log incident** in the other tab to report a critical door alarm. Check that the emergency appears above the reader alert within a poll and opens the linked incident. **View alert queue** returns to that alert.
2. Claim the alert, acknowledge it, add a note and escalate with a reason. Check **Mine** and the timestamps in **Alert history**. Try claiming the same alert with Operator 2 in the second tab. A stale request must be rejected, and an up-to-date view must show the current owner.
3. Leave a draft with Operator 1 and select **Simulate offline**. In the second tab select **Supervisor · A**, choose the same alert and reassign with a reason. Reconnect the first tab and check the warning. The draft cannot follow the changed version.
4. As **Operator 2 · A**, acknowledge again and resolve with a reason. As supervisor, find it in **Resolved** and reopen it. Check that it is unassigned with the previous ownership, acknowledgement, escalation and resolution events intact.
5. Check **Shift handover** for open alert references without operator notes. Switch to **Operator 1 · B** and verify Westgate Logistics has its own queue. The role selector changes the synthetic identity for this tab.

SEC-023 missed and late patrols enter at High priority. SEC-026 emergencies and SEC-029 escalated drills enter at Critical priority. Each source is admitted once per queue. Acknowledging or resolving an alert does not complete a patrol, close an incident or acknowledge an SOS. No external messages or dispatch occur.

Each company has one demonstration site, two operators and a supervisor. The browser polls every three seconds. A single Node process checks the actor, site, shift, version and command key, then publishes the updated alert with its history and receipt without yielding. Each company has a 2,000-command limit. Restart clears queue history and receipts. Only the separate synthetic SOS journal (`.local/sec030-drills.jsonl`) survives and can repopulate unresolved escalations. The shared example feed and earlier response drill are excluded from site queues.

### Verification

The in-app browser exercise covered two-tab intake, ownership, notes, escalation, offline transfer, discarded stale draft, fresh acknowledgement, resolution, reopening, company switch, incident navigation and handover. Checked the desktop and 375-pixel layout. A role change initially selected the top alert even within one company. The corrected selector retains the current alert within the company and clears the previous company’s view before loading another.

The patrol clock regression test first reported a receipt 20 minutes in the future after a simulated jump. Receipt time now comes from the shift clock. All six focused tests passed with `node --test backend/scripts/site-alerts-preview.test.mjs`. Production still needs authenticated access, durable transactional history, multi-process concurrency and recovery checks, and scoped delivery.

The full backend suite passed all 427 tests with `node --test backend/scripts/*.test.mjs`. The browser retest kept the medium alert selected after switching to the same company’s supervisor and displayed only the other company’s queue after switching sites.

## Earlier single-company preview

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
