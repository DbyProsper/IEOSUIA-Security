# SEC-029 panic SOS and escalation policy

DELL, 14 December 2026. Codex implemented and tested this SEC-029-WEB training preview in the DELL Security interface chat. The configured scoped Project Manager helper was unavailable. No live PM state was verified or updated. Independent review and product acceptance remain open.

## Requirements

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-029-panic-sos-and-escalation-policy) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-029--panic-sos-and-escalation-policy) classify this as F3 Emergency, critical risk. SEC-013 and SEC-006 are prerequisites. The original criterion remains open.

> SOS is durably received, deduplicated, acknowledged and escalated; lost connectivity has disclosed fallback

## Local walkthrough

Open [SOS drill](http://127.0.0.1:53323/#sos). To restart the synthetic preview from the repository root when port 53323 is free, run the following command.

```powershell
node --input-type=module -e "import {startOperationsPreview} from './backend/scripts/operations-preview.mjs'; await startOperationsPreview(53323)"
```

1. As **Guard 01**, choose **Start SOS drill**. The timeline shows device creation and local server receipt separately in SAST.
2. Switch **Demo user** to **Operator 01**, select **Acknowledge drill**, then **Escalate to supervisor**.
3. As **Supervisor 01**, choose an outcome and **Resolve drill**. Switch back to **Guard 01** to start another exercise.
4. Leave a received drill unacknowledged for 30 seconds. Check for **Acknowledgement overdue**. Late acknowledgement leaves the escalation visible and lets the supervisor resolve the drill.
5. To try a delayed tap, enable **Simulate offline** before starting. Check for **Unconfirmed** and the backup channel notice. Turn off the simulation and select **Retry same action**. The tab reuses the original request ID.

The 30-second window from receipt, single fictional post, selectable roles, mandatory escalation before closure and fixed outcomes are preview choices. There is no real emergency contact, location capture, messaging or dispatch. The local API holds up to 100 drills per process with one active at a time. The UI shows up to five previous drills. Restarting loses server records. A pending guard tap can survive reload through same-tab session storage for the same shift. Retry is explicit.

## DELL verification

All 50 tests passed with `node --test backend/scripts/operations-preview.test.mjs`. Four SEC-029 tests exercise repeated requests, delayed delivery, missed deadlines without an operator, late and competing acknowledgements, manual escalation, accidental activation closure, role restrictions, stale shifts and invalid fields.

A separate browser shift covered offline reload and retry, manual escalation, both outcomes and automatic escalation at 30 seconds. The supervisor could only resolve the overdue drill after the operator acknowledged it. The countdown was also checked at 390 pixels. The first offline walkthrough showed a misleading Ready badge. After correction and reload, the pending card displayed Unconfirmed and the previous drill stayed separate until retry produced the next receipt.

## Remaining work

Verify authenticated roles and tenant and site boundaries, durable MariaDB receipts and deduplication, restart recovery and reliable escalation jobs. Test actual network loss, mobile app termination and recovery. Confirm timing, staffing, evidence and location rules and approved fallback procedures before any operational use. The selectable supervisor role does not constitute independent review.
