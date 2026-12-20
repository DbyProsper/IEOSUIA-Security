# SEC-042 · IEOSUIA SMS and push dispatch

## Consent and Outbox checkpoint · 20 December 2026

Open [SMS & push on DELL](http://127.0.0.1:53388/#notifications). To restart a clean demo from the repository root with that port free, run

```powershell
node --input-type=module -e "import {startOperationsPreview} from './backend/scripts/operations-preview.mjs'; await startOperationsPreview(53388)"
```

1. As **Operator · A**, keep Guard 01 at Northbank. Choose **Lose confirmation after acceptance** and **Simulate SMS**. Reload the same tab and choose **Recover confirmation**. Check for one SMS, R11.65 remaining and 24 messages left. Choose **Simulate receipt**. The attempt and receipt should share a mock reference.
2. Switch to **Company admin · A**. Select **Provider outage**, then **Simulate SMS**. The failed SMS offers a retry. Open **Schedule in Outbox**, choose **60 seconds** and **Accept on first attempt**, then schedule the demo SMS for the same guard.
3. Follow **Delivery history** back to SMS & push. Under **Recipient consent** choose **Simulate SMS opt-out** before the job is due. SMS is disabled. Push remains available. After the due time, the Outbox shows a dead letter with zero attempts.
4. Choose **Simulate SMS opt-in**. Expand **Consent history** to see both changes. The failed SMS still cannot be retried. A fresh SMS can use consent v3. Push stays on v1.

### Boundaries and verification

- Demo administrators can simulate a fictional guard's choice for a valid destination. Operators can inspect consent. The preview records channel, previous and current choices, version, profile, time and request ID. No real consent is collected. Live delivery remains blocked.
- The preview assumes a new opt-in only covers newly prepared messages. SEC-006 and SEC-042 check the channel version on scheduling, sending, retry and approved replay. Legacy requests without a consent version refer to v1 only. Previously accepted messages can still reconcile and receive a simulated receipt.
- Recovery looks up the original action by key on the same profile, subject to site and role checks. The tab stores the pending key and preview shift ID only. After reload, reselect the originating profile if necessary. Without tab storage only in-memory recovery is available. A missing result requires checking history. Restarting the preview clears the records.
- Codex implemented and tested this checkpoint locally. All 22 focused tests and all 495 backend script tests passed. In-app browser checks at 1440, 820 and 360 px covered lost confirmation and reload, one charge, receipt, failed retry eligibility, an SMS stopped before the first Outbox attempt, free push, consent history, renewal, and a separate low-credit Company B.
- The configured Project Manager helper is unavailable on DELL. Current workflow status is unverified. No PM writes or independent review took place. The supported provider contract, authenticated consent and receipts, durable delivery and audit records, mobile verification and formal acceptance remain pending.

## Earlier checkpoint · 16 December 2026

Local web checkpoint on DELL, 16 December 2026. Codex implemented and tested the preview. Independent review and formal acceptance remain pending. The scoped Project Manager helper was unavailable on DELL. The 11 December snapshot lists SEC-042-WEB as PROPOSED v1. Live state remains unverified and no PM records changed.

[SEC-042](PROJECT_FEATURE_INVENTORY.md#sec-042-ieosuia-sms-and-push-dispatch) is F4 Integration, medium risk. SEC-006 remains a prerequisite for acceptance.

> Messaging requires supported provider contract, template approval, consent and retry/dedupe evidence

### Walkthrough

Open [SMS & push](http://127.0.0.1:53337/#notifications) from the local operations desk. To start another fresh preview from the repository root, run `node backend/scripts/operations-preview.mjs` with port 53309 free and open [the default preview](http://127.0.0.1:53309/#notifications). Each server has its own in-memory state.

1. As Operator · A, keep Guard 01 and Shift reminder. Choose **Provider outage** and **Simulate SMS**. The failed attempt costs nothing. The balance stays at R12.00.
2. Choose **Lose confirmation after acceptance** in the composer, then **Retry simulation · R0.35** on the failed record. Choose **Recover confirmation**. Expect one message, two attempts, one R0.35 charge, R11.65 left and 24 messages remaining.
3. Choose **Simulate receipt** and expand **Attempt history**. The sent event and receipt share the same mock reference. The balance remains unchanged.
4. Guard 02 opts out of SMS and accepts push. Guard 03 has an invalid destination. A draft briefing requires Company admin · A to approve it. Approval advances its version and leaves sending as a separate action.
5. Company admin · B sees Westgate, separate templates and separate history. R0.10 cannot cover the simulated SMS fee. Push costs R0.00.

### Scope and assumptions

- The same-origin `/api/preview/operations/notifications` route uses fixed synthetic profiles, templates and recipients. The selector provides no authentication. The server checks company and site access, template approval and version, channel consent, destination validity, quota and balance. No external provider, device, contact details, money or real messages are involved.
- The mock contract treats an outage as a definitive failure. It consumes credit and quota only upon simulated acceptance. Receipt confirmation is a separate manual simulation. The local examples use 35 cents per SMS, free push, 25 accepted messages per company, three attempts per message, 100 messages and 500 stored commands per company.
- Replaying the same actor's request key and fields returns the original result with current history. A retry after failure creates a new attempt on the existing message. The browser keeps unresolved request keys in memory while switching views. After a full page reload, check history before simulating again. Server restarts clear all preview records.
- Remaining work includes verifying a supported provider contract and sandbox, authenticated roles, durable consent, a transactional outbox and audit history, authenticated receipt processing with duplicate handling, recovery across restarts, Flutter and physical device checks, and independent review.

### Verification

Codex ran the full backend scripts suite twice on DELL. All 150 tests passed both times, including eight SEC-042 tests in `backend/scripts/notifications-preview.test.mjs`. They cover concurrent replay, receipts, template approval, foreign company and site restrictions, invalid recipients, consent, insufficient credit, invalid commands, attempts, lost confirmation, contract availability, quota and revoked access. Five changed scripts passed syntax checks.

Browser checks at 1440, 820 and 360 px included keyboard activation, outage and recovery, a single charge, receipt history, channel consent, template approval, company isolation and free push. An opt-out initially repeated the warning in a green banner. After the fix, the browser showed one warning with the disabled SMS button. The test server was separate from the fresh checkpoint.
