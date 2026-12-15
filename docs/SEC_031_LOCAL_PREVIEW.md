# SEC-031 response dispatch and responder status

DELL, 15 December 2026. Codex implemented and tested this local synthetic SEC-031-WEB checkpoint. No independent review was performed. The scoped PM helper was unavailable, so current PM state is unverified and no PM records were changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-031-response-dispatch-and-responder-status) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-031--response-dispatch-and-responder-status) identify F3 Control room, critical risk, with SEC-030 as predecessor. Original acceptance remains open.

> Dispatch assigns authorized responders and records enroute, arrived, resolved with durable timestamps

## Try the training shift

Open [Response drill](http://127.0.0.1:53325/#responses). To start a fresh shift from the repository root when port 53325 is free, run `node backend/scripts/response-drill-demo.mjs`. This process has separate in-memory records from port 53324.

1. As Operator 01 select **Assign demo responder** on ALT-002 at Westgate Logistics. Choose Responder 01 and confirm. The ETA stays unavailable because the simulated location sample is delayed.
2. Open [Alert queue](http://127.0.0.1:53325/#alerts) on the same port. Resolve alert is disabled. Follow the response link back to ALT-002.
3. Change Demo user to Responder 01. Accept the request, mark en route, mark on scene and resolve the response. Check the five SAST timestamps. The alert and incident stay separate.
4. For a second drill, claim and acknowledge ALT-001 in the queue. Follow its response link. Assign a demo responder, switch to Supervisor 01 and cancel before arrival. Operator 01 can assign again with the previous events preserved.

## Preview decisions and limits

The acknowledged alert owner can assign an available responder from the same fictional region. One active response per alert and responder is allowed. Only the selected responder can advance status. The owner or supervisor can cancel before arrival. Active responses prevent alert resolution. These are preview choices for review. The map shows fictional sites only. There are no real dispatches, location collection, calls or messages.

The board polls every three seconds. The local API checks shift, actor, alert and response versions and retains idempotency receipts for up to 2,000 successful commands. The process keeps server timestamps in memory. Restart clears all history. Production acceptance needs durable MariaDB transaction and recovery tests, authenticated tenant and role enforcement, dynamic revocation, multi-process concurrency, approved operational rules, mobile verification and independent review.

## Checks

`node --test backend/scripts/operations-preview.test.mjs` passed 60 of 60, including five SEC-031 tests. They cover duplicate submissions and races, wrong region, a revoked fixture, delayed location, double booking, reassignment, cancellation after arrival, terminal state and reopening. JavaScript syntax checks passed.

A separate loopback shift demonstrated queue linking, full response progression, separate alert closure controls, pre-arrival cancellation and history after page reload. Keyboard checks covered dialog entry, Escape returning focus and status focus. Desktop, 820 px and 390 px views were inspected. The initial tablet sidebar clipped the brand and the phone layout placed actions below the map. Spacing, action placement, selector text and role focus were adjusted and rechecked.
