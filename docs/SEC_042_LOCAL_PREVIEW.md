# SEC-042 · IEOSUIA SMS and push dispatch

Local web checkpoint on DELL, 16 December 2026. Codex implemented and tested the preview. Independent review and formal acceptance remain pending. The scoped Project Manager helper was unavailable on DELL. The 11 December snapshot lists SEC-042-WEB as PROPOSED v1. Live state remains unverified and no PM records changed.

[SEC-042](PROJECT_FEATURE_INVENTORY.md#sec-042-ieosuia-sms-and-push-dispatch) is F4 Integration, medium risk. SEC-006 remains a prerequisite for acceptance.

> Messaging requires supported provider contract, template approval, consent and retry/dedupe evidence

## Walkthrough

Open [SMS & push](http://127.0.0.1:53337/#notifications) from the local operations desk. To start another fresh preview from the repository root, run `node backend/scripts/operations-preview.mjs` with port 53309 free and open [the default preview](http://127.0.0.1:53309/#notifications). Each server has its own in-memory state.

1. As Operator · A, keep Guard 01 and Shift reminder. Choose **Provider outage** and **Simulate SMS**. The failed attempt costs nothing. The balance stays at R12.00.
2. Choose **Lose confirmation after acceptance** in the composer, then **Retry simulation · R0.35** on the failed record. Choose **Recover confirmation**. Expect one message, two attempts, one R0.35 charge, R11.65 left and 24 messages remaining.
3. Choose **Simulate receipt** and expand **Attempt history**. The sent event and receipt share the same mock reference. The balance remains unchanged.
4. Guard 02 opts out of SMS and accepts push. Guard 03 has an invalid destination. A draft briefing requires Company admin · A to approve it. Approval advances its version and leaves sending as a separate action.
5. Company admin · B sees Westgate, separate templates and separate history. R0.10 cannot cover the simulated SMS fee. Push costs R0.00.

## Scope and assumptions

- The same-origin `/api/preview/operations/notifications` route uses fixed synthetic profiles, templates and recipients. The selector provides no authentication. The server checks company and site access, template approval and version, channel consent, destination validity, quota and balance. No external provider, device, contact details, money or real messages are involved.
- The mock contract treats an outage as a definitive failure. It consumes credit and quota only upon simulated acceptance. Receipt confirmation is a separate manual simulation. The local examples use 35 cents per SMS, free push, 25 accepted messages per company, three attempts per message, 100 messages and 500 stored commands per company.
- Replaying the same actor's request key and fields returns the original result with current history. A retry after failure creates a new attempt on the existing message. The browser keeps unresolved request keys in memory while switching views. After a full page reload, check history before simulating again. Server restarts clear all preview records.
- Remaining work includes verifying a supported provider contract and sandbox, authenticated roles, durable consent, a transactional outbox and audit history, authenticated receipt processing with duplicate handling, recovery across restarts, Flutter and physical device checks, and independent review.

## Verification

Codex ran the full backend scripts suite twice on DELL. All 150 tests passed both times, including eight SEC-042 tests in `backend/scripts/notifications-preview.test.mjs`. They cover concurrent replay, receipts, template approval, foreign company and site restrictions, invalid recipients, consent, insufficient credit, invalid commands, attempts, lost confirmation, contract availability, quota and revoked access. Five changed scripts passed syntax checks.

Browser checks at 1440, 820 and 360 px included keyboard activation, outage and recovery, a single charge, receipt history, channel consent, template approval, company isolation and free push. An opt-out initially repeated the warning in a green banner. After the fix, the browser showed one warning with the disabled SMS button. The test server was separate from the fresh checkpoint.
