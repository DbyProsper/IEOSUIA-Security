# SEC-006 · Background jobs and notification outbox

Codex implemented and tested this local preview on DELL on 16 December 2026. The scoped Project Manager helper was unavailable on DELL. The 11 December planning snapshot lists SEC-006 and nine tasks as PROPOSED v1. Live state is unverified. Independent review and formal acceptance are pending. No PM records changed.

[SEC-006](PROJECT_FEATURE_INVENTORY.md#sec-006-background-jobs-and-notification-outbox) is a high-risk F0 Platform requirement with prerequisites SEC-003 and SEC-004. Its original acceptance criterion remains open.

> Each scheduled message is idempotent, retryable, dead-lettered and traceable by company

## Test on DELL

Open [Notification outbox](http://127.0.0.1:53347/#outbox) below **SMS & push**. For another fresh instance, run `node backend/scripts/operations-preview.mjs` from the repository root with port 53309 free and open [the default preview](http://127.0.0.1:53309/#outbox).

1. As **Operator · A**, keep **First attempt fails** and choose **Schedule demo SMS**. The first attempt runs after three seconds. The retry succeeds about four seconds later. Expand **Job history** and check **Delivery history**. Both show two attempts. One R0.35 demo charge leaves R11.65 and 24 messages.
2. Return via **Schedule in Outbox**. Choose **Persistent outage** and schedule another SMS. After about 16 seconds, select **Dead letters**. There are three failed attempts and no additional charge.
3. Switch to **Company admin · A**. Choose **Approve replay** on that job before expiry. Check the original ID, approval and fourth attempt in the same history. The simulated provider recovers and accepts once.
4. Switch to **Company admin · B**. Its queue is separate and R0.10 cannot cover SMS. Choose **Push** and **Worker stops after acceptance**. The monitor reconciles the mock acceptance after five seconds. One quota unit is consumed.
5. **Invalid queued message** stops before simulated delivery. No replay is offered for that job.

## Boundaries and assumptions

The local GET and POST endpoint `/api/preview/operations/outbox` uses synthetic profiles, company and site scope, shift ID, versions and actor-bound UUID request keys. Reusing an identical command returns its original receipt and current history. The browser retains an unresolved key across view changes. Check history after reloading the page before scheduling another message.

SEC-042 supplies approved templates, fictional recipients, consent checks, balances and accepted delivery records. A local timer checks due jobs every half-second. The preview allows 50 jobs per company, start delays of 3, 15 or 60 seconds, retry delays of 4 and 8 seconds, a five-minute delivery window and one admin-approved replay for exhausted outages. Failed attempts remain in Outbox. **Succeeded** means the mock accepted the message. Recipient confirmation remains a separate simulation in SMS & push. No live provider, delivery or financial transaction is involved.

All jobs, command receipts and history reset when the server restarts. The interruption scenario simulates losing the worker response within one process. Acceptance still needs authenticated authorization, a durable MariaDB outbox and audit trail, concurrent worker leases, process and database restart recovery, provider timeout and reconciliation tests under an approved contract, operational monitoring and independent review.

## Verification

All 241 backend script tests passed, including nine SEC-006 tests. Run `node --test backend/scripts/outbox-preview.test.mjs` for the focused cases or `node --test backend/scripts/*.test.mjs` for the suite. Seven changed scripts passed syntax checks.

The browser exercise covered retries, dead letters, approval, company isolation and interrupted push recovery. An initial delivery view counted only the final accepted attempt. After correction, a two-attempt job showed the same count in both views and one charge. The banner tracked each transition. No horizontal page overflow was observed at 1440, 820 and 360 px.
