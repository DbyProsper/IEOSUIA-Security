# SEC-031 response dispatch and responder status

## Site response drills on DELL · 19 December 2026

Codex implemented and tested the local web and API checkpoint using the SEC-031 brief and inventory linked below. The scoped Project Manager helper was unavailable on DELL. Current PM state remains unverified and no PM records changed. Independent review and original acceptance are pending.

Open [Alert queue](http://127.0.0.1:53376/#alerts). To start a new demo shift when port 53376 is free, run `node backend/scripts/site-responses-demo.mjs` from the repository root. Use fictional data only. The earlier SEC-030 server on 53375 has its own queue.

1. As **Operator 1 · A**, claim and acknowledge the reader alert or a critical incident alert. Follow **Response drill →**. If the board already shows **Ready to assign**, start at step 2.
2. Choose **Assign demo responder**, select **Responder 01 · A** and confirm. The ETA stays unavailable because the location sample is delayed. The map is fictional.
3. Keep the operator's alert queue open. In a second tab open [Response drill](http://127.0.0.1:53376/#responses) and change **Demo user** to **Responder 01 · A**. Select **Accept request**, **Mark en route** and **Mark on scene**. Check the operator's queue and shift handover for the same response reference, responder and status. Alert resolution stays disabled while the response is active.
4. After arrival, cancellation is unavailable. Choose **Resolve response** as the responder. Check the five SAST timestamps. The operator can now resolve the alert separately. The source incident stays separate.
5. Try a second assignment on another acknowledged alert. The owner or supervisor can cancel before arrival and the owner can assign again. Switch to **Operator 1 · B** to check Westgate's separate queue and history.

The board polls every three seconds. Demo permissions restrict assignment to the acknowledging owner and status changes to the assigned responder. A responder can cover one active alert at a time. Commands bind the shift, actor, site, company, alert, target and versions. Each company retains up to 2,000 successful command receipts per shift for duplicate handling.

The server flushes status events to a separate hash-chained JSON lines file per company under `.local/` before publishing them. Each file is limited to 8 MiB. Preserve the files if a write or recovery check fails. Restarting creates a fresh alert queue. **Previous shifts** shows up to ten recent response timelines for the selected demo identity. Earlier assignments remain read-only, including interrupted drills. References can repeat across shifts, so use the shift identifier too.

No live dispatch, calls, messaging, GPS tracking or external ETA provider is connected. The role picker simulates identities. Production still requires authenticated access, dynamic revocation, approved operational rules, transactional MariaDB persistence, recovery and concurrency testing, and mobile validation.

### Verification on DELL

All six tests in `backend/scripts/site-responses-preview.test.mjs` passed. They cover assignment races, retries, wrong region and revoked fixtures, role and company isolation, ownership transfer, double booking, ordered progress, late cancellation, restart history and failed writes. The full `node --test backend/scripts/*.test.mjs` run passed 433 of 433. Syntax checks passed for the four changed web scripts.

The in-app browser showed the operator and responder tabs updating through resolution, the delayed ETA explanation, the alert closure guard, the on-scene handover and the separate company B queue. At 375 × 812 the responder controls fit without horizontal overflow. After restarting the preview, the five recorded timestamps matched the original drill. A new critical incident opened the correct ready-to-assign alert.

## Earlier single-board preview · port 53325

DELL, 15 December 2026. Codex implemented and tested this local synthetic SEC-031-WEB checkpoint. No independent review was performed. The scoped PM helper was unavailable, so current PM state is unverified and no PM records were changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-031-response-dispatch-and-responder-status) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-031--response-dispatch-and-responder-status) identify F3 Control room, critical risk, with SEC-030 as predecessor. Original acceptance remains open.

> Dispatch assigns authorized responders and records enroute, arrived, resolved with durable timestamps

### Try the training shift

Open [Response drill](http://127.0.0.1:53325/#responses). To start a fresh shift from the repository root when port 53325 is free, run `node backend/scripts/response-drill-demo.mjs`. This process has separate in-memory records from port 53324.

1. As Operator 01 select **Assign demo responder** on ALT-002 at Westgate Logistics. Choose Responder 01 and confirm. The ETA stays unavailable because the simulated location sample is delayed.
2. Open [Alert queue](http://127.0.0.1:53325/#alerts) on the same port. Resolve alert is disabled. Follow the response link back to ALT-002.
3. Change Demo user to Responder 01. Accept the request, mark en route, mark on scene and resolve the response. Check the five SAST timestamps. The alert and incident stay separate.
4. For a second drill, claim and acknowledge ALT-001 in the queue. Follow its response link. Assign a demo responder, switch to Supervisor 01 and cancel before arrival. Operator 01 can assign again with the previous events preserved.

### Preview decisions and limits

The acknowledged alert owner can assign an available responder from the same fictional region. One active response per alert and responder is allowed. Only the selected responder can advance status. The owner or supervisor can cancel before arrival. Active responses prevent alert resolution. These are preview choices for review. The map shows fictional sites only. There are no real dispatches, location collection, calls or messages.

The board polls every three seconds. The local API checks shift, actor, alert and response versions and retains idempotency receipts for up to 2,000 successful commands. The process keeps server timestamps in memory. Restart clears all history. Production acceptance needs durable MariaDB transaction and recovery tests, authenticated tenant and role enforcement, dynamic revocation, multi-process concurrency, approved operational rules, mobile verification and independent review.

### Checks

`node --test backend/scripts/operations-preview.test.mjs` passed 60 of 60, including five SEC-031 tests. They cover duplicate submissions and races, wrong region, a revoked fixture, delayed location, double booking, reassignment, cancellation after arrival, terminal state and reopening. JavaScript syntax checks passed.

A separate loopback shift demonstrated queue linking, full response progression, separate alert closure controls, pre-arrival cancellation and history after page reload. Keyboard checks covered dialog entry, Escape returning focus and status focus. Desktop, 820 px and 390 px views were inspected. The initial tablet sidebar clipped the brand and the phone layout placed actions below the map. Spacing, action placement, selector text and role focus were adjusted and rechecked.
