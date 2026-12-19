# SEC-029 panic SOS and escalation policy

## Site drill checkpoint · DELL · 19 December 2026

Codex implemented and tested the local SEC-029 web checkpoint against the checked-in brief and feature inventory. The scoped PM helper was unavailable on DELL. Live workflow state remains unverified and unchanged. Independent review, SEC-013 and SEC-006 prerequisite acceptance and product acceptance remain open. The supervisor selector exercises a demo role only.

Start `node backend/scripts/site-sos-demo.mjs` from the repository root when port 53374 is free. Open [SOS drill](http://127.0.0.1:53374/#sos). All people, locations, signals and handovers are fictional. There is no live location, call, message or dispatch.

1. Choose **Guard 11 · A**. If off duty, open attendance, allow simulated GPS for this duty, choose **At the gate** and clock in. Return through **SOS drill**. Check that the assigned post, handset and clock-in match the published shift.
2. Turn on **Simulate offline** and press **Start SOS drill**. Confirm **Unconfirmed**, the backup-channel warning and the absence of a new server receipt. Reload or turn off the simulation. Select **Retry same action**. Compare handset creation with server receipt time.
3. Open the operator view and acknowledge within 30 seconds. Escalate manually and open supervisor review. Follow **Review shift handover** and verify the matching open item requires separate review. Return via **Open SOS drill**. Choose **Accidental activation confirmed**, check the confirmation and resolve. Reopen the handover to check the item has cleared.
4. Start another drill and leave it unacknowledged. Check the automatic escalation after 30 seconds. Supervisor B should see no Company A record. A late acknowledgement by Operator A keeps the escalation visible. Supervisor A can now confirm **Drill completed** and resolve.

The demo retains the previous 30-second policy from receipt, explicit escalation before closure and controlled outcomes. One signal may be active per site. Guard requests use the enrolled browser key and active duty. A pending guard tap uses local browser storage when available, otherwise memory. Retry is explicit. Operator and supervisor pending actions are held in memory. The guard location shown is the assigned post at clock-in. The preview uses a single local process and a flushed, hash-linked synthetic journal at `.local/sec029-drills.jsonl` (ignored by Git, outside the web assets). It limits new drills to 1,000 and shows the latest plus five previous records per site. After restart the shift is rebuilt and guards must clock in again. Previously recorded receipts can be recovered by a freshly authorized identical retry. Unreceived actions from an earlier shift are rejected. Keep a damaged journal for review.

**Verification.** All five focused tests in `backend/scripts/site-sos-preview.test.mjs` passed. All 421 tests in `node --test backend/scripts/*.test.mjs` passed. Coverage includes concurrent taps, mismatched payloads, role and site restrictions, loss of duty, offline delay, competing acknowledgement, closure, restart with a lost response, missed escalation, failed storage and rejection of a torn journal.

In the DELL in-app browser, SOS-1001 covered offline reload, manual retry, handover and accidental activation closure. SOS-1002 was received at 17:10:33 SAST and automatically escalated at 17:11:03. Late acknowledgement preserved escalation. Company B showed no matching signal and the open handover item cleared on closure. The initial mobile view placed the action below a full navigation list. After adding a compact menu and pinning the action while scrolling, the first pinned version covered the footer. Added clearance and verified the warning came into view on a pinned tap at 375 × 812. SOS-1003 completed the mobile retry, acknowledgement, escalation and resolution path. Restored the desktop viewport.

**Still open.** Authenticated operator and supervisor access, production MariaDB durability and reliable escalation jobs, native handset termination and real connectivity loss, operational timing and fallback approval, evidence policy and SEC-030 site queue integration require separate verification. The site demo keeps the old shared alert queue isolated. The journal has no multi-writer guarantees or independent tamper protection.

## Earlier single-post checkpoint · 14 December

DELL, 14 December 2026. Codex implemented and tested this SEC-029-WEB training preview in the DELL Security interface chat. The configured scoped Project Manager helper was unavailable. No live PM state was verified or updated. Independent review and product acceptance remain open.

### Requirements

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-029-panic-sos-and-escalation-policy) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-029--panic-sos-and-escalation-policy) classify this as F3 Emergency, critical risk. SEC-013 and SEC-006 are prerequisites. The original criterion remains open.

> SOS is durably received, deduplicated, acknowledged and escalated; lost connectivity has disclosed fallback

### Earlier local walkthrough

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

### Earlier DELL verification

All 50 tests passed with `node --test backend/scripts/operations-preview.test.mjs`. Four SEC-029 tests exercise repeated requests, delayed delivery, missed deadlines without an operator, late and competing acknowledgements, manual escalation, accidental activation closure, role restrictions, stale shifts and invalid fields.

A separate browser shift covered offline reload and retry, manual escalation, both outcomes and automatic escalation at 30 seconds. The supervisor could only resolve the overdue drill after the operator acknowledged it. The countdown was also checked at 390 pixels. The first offline walkthrough showed a misleading Ready badge. After correction and reload, the pending card displayed Unconfirmed and the previous drill stayed separate until retry produced the next receipt.

### Remaining work at that checkpoint

Verify authenticated roles and tenant and site boundaries, durable MariaDB receipts and deduplication, restart recovery and reliable escalation jobs. Test actual network loss, mobile app termination and recovery. Confirm timing, staffing, evidence and location rules and approved fallback procedures before any operational use. The selectable supervisor role does not constitute independent review.
