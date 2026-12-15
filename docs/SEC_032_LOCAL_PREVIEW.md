# SEC-032 operational messaging and radio log

DELL, 15 December 2026. Codex implemented and tested this synthetic SEC-032-WEB preview. Independent review remains outstanding. The configured scoped Project Manager helper was absent on DELL. The local planning snapshot cannot establish current PM status. No PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-032-operational-messaging-and-radio-log) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-032--operational-messaging-and-radio-log) identify F3 Control room, high risk, with SEC-003 and SEC-009 as predecessors. Original acceptance remains open.

> Operational messages and radio log entries respect site access, delivery states and audit

## Try the training shift

Open [Messages & radio](http://127.0.0.1:53326/#communications). When port 53326 is free, `node backend/scripts/communications-demo.mjs` starts a new shift from the repository root. This shift is separate from the response drill on port 53325.

1. Start as Operator 01 at Westgate Logistics. MSG-004 awaits a receipt. Switch to Guard 01 and confirm only MSG-003 appears. Return to Operator 01, simulate delivery and expand MSG-004’s audit history. Guard 01 now sees the reply.
2. Enter a fictional message, select **Simulate lost confirmation** and send it. Choose **Retry same request** on this page. Check that only one new entry appears. Simulate failure and confirm Guard 01 cannot see it.
3. As Operator 01 post a **Site bulletin**. Simulate delivery to Guard 01 and failure for Supervisor 01. Check the two results in the audit. Guard 01 can read the bulletin and sees only their own receipt. Guard 02 has a separate site.
4. As Operator 01 at Westgate, open **Radio log**, choose **Outgoing**, select the other party and record a fictional exchange. Reload, reopen the log and check its Recorded status and timestamp.

## Preview decisions and limits

Direct chats use one peer. Operators and supervisors can publish to all other current site members. A radio exchange records direction and the other party for site members. These permission choices need review. A demo user selector stands in for authentication. The server checks demo company and site membership on requests. When access is absent at receipt time the pending delivery becomes Withheld. A retained historical conversation does not grant permission to send. Only simulated receipts change message delivery status. No real messages or radio traffic leave the machine.

This page polls every three seconds and displays server times in SAST. Drafts and pending retry keys last only while the view stays mounted. Resolve missing confirmations before leaving. If you leave, inspect the history before resubmitting. The server retains entries, audit and up to 2,000 successful command receipts in memory until restart.

## Checks

`node --test backend/scripts/communications-preview.test.mjs backend/scripts/operations-preview.test.mjs` passed 67 of 67. Seven SEC-032 cases cover unreceived messages, ambiguous sends and exact retry, another company sharing a site index, revocation at receipt, mixed bulletin outcomes, competing terminal receipts and site-scoped radio entries. JavaScript syntax checks passed.

In a separate loopback shift, Codex exercised keyboard audit expansion, retry after simulated confirmation loss, delivery and failure, role and site switching, a mixed-outcome bulletin and recording an outgoing radio exchange. Desktop, 820 px and 390 px layouts were inspected.

Acceptance still requires authenticated tenant and site enforcement, durable storage and recovery, provider integration and receipt validation, real concurrency and revocation checks, mobile testing and independent review.
