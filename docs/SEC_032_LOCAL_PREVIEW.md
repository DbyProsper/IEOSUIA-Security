# SEC-032 operational messaging and radio log

## Site communications on DELL · 19 December 2026

Codex implemented and tested this local web and API checkpoint against the brief and inventory linked below. The configured Project Manager helper was unavailable on DELL. Current PM state remains unverified and no PM records changed. Independent review and original acceptance are pending.

Open [Messages & radio](http://127.0.0.1:53377/#communications/1/operator-A). When port 53377 is free, run `node backend/scripts/site-communications-demo.mjs` from this repository. Use fictional details only. The alert queue and site pages on this port link to their own company’s communications. No messages or radio traffic leave the PC.

1. As **Operator 1 · A**, choose **Guard · A**. Select **Simulate lost confirmation**, send a demo message and use **Retry same request**. Confirm a single new message appears under **Pending**. Open [Guard · A](http://127.0.0.1:53377/#communications/1/guard-A) in another tab. The new message should be absent.
2. Use **All** and **Simulate delivery** on the operator side. Check for the delivered message in the guard tab within a poll. Expand **Audit history** to compare the separate submission and receipt events.
3. As operator, post a **Site bulletin**. Simulate delivery for one recipient and failure for another. Check each recipient’s view. A guard can read a delivered bulletin and cannot publish one. The filters count entries, so a bulletin with multiple recipients can match both pending and failed filters.
4. Under **Radio log** choose a direction and other party, then record a fictional exchange. Check the matching direction filter and the other site member’s log. A radio entry is recorded immediately and has no delivery action. Switch to **Operator 1 · B** and verify Westgate has separate records. Follow **Alert queue →** and **Messages & radio →** back to the same operator.
5. Send another pending chat to Guard A. As **Supervisor · A**, expand **Guard access drill**, revoke the demo guard’s mailbox access, then restore it. The open guard view should clear on the next successful access check. Refresh the guard view after restoration. A late delivery attempt for the earlier pending chat must say **Withheld**. Only this preview’s mailbox access changes. Restore access when finished.

### Local storage and limits

The web view polls every three seconds. A paused connection hides the scoped feed until access can be checked. Drafts and exact retry commands live in the open view. Reconcile an uncertain send there before navigating away. After reload or restart, inspect the journaled history before submitting anything again.

Each company has one fictional site and a separate local, hash-chained JSON lines journal under `.local/`. The server flushes a record before publishing it. Restart restores the mailbox, outstanding receipts, radio records, access setting and audit history. A revoked guard who regains access can again see previously delivered messages and the site radio log. A message awaiting guard delivery when access was revoked cannot be released by a later grant. Supervisors see the ten most recent access changes. The demo retains up to 2,000 command confirmations per company per shift and limits each journal to 4 MiB. Preserve the journal for review if an append or startup check fails.

The user selector and receipt buttons simulate identities and provider outcomes. Local files contain fictional text in plain form. Production requires authenticated permissions and revocation, MariaDB transactions and recovery, authenticated provider receipts, cross-process concurrency and native mobile verification.

### Verification on DELL

The six new site tests and seven earlier communications tests passed. The full `node --test backend/scripts/*.test.mjs` run passed 439 of 439 with no skips. Checks included duplicate recovery, conflicting receipts, cross-company denial, recipient privacy, access changes, restart, failed writes and incomplete journal recovery. Syntax checks passed for the three changed web scripts.

In the in-app browser Codex checked lost confirmation and retry, delivery between tabs, withheld delivery after revocation and restoration, mixed bulletin outcomes, radio direction filtering and Westgate queue navigation. The 375 × 812 chat and radio views fit without horizontal page overflow. After restarting the preview, the delivered and withheld chats, mixed bulletin and radio record remained visible. The demo guard’s access was restored.

## Earlier training shift · port 53326

DELL, 15 December 2026. Codex implemented and tested this synthetic SEC-032-WEB preview. Independent review remains outstanding. The configured scoped Project Manager helper was absent on DELL. The local planning snapshot cannot establish current PM status. No PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-032-operational-messaging-and-radio-log) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-032--operational-messaging-and-radio-log) identify F3 Control room, high risk, with SEC-003 and SEC-009 as predecessors. Original acceptance remains open.

> Operational messages and radio log entries respect site access, delivery states and audit

### Try the training shift

Open [Messages & radio](http://127.0.0.1:53326/#communications). When port 53326 is free, `node backend/scripts/communications-demo.mjs` starts a new shift from the repository root. This shift is separate from the response drill on port 53325.

1. Start as Operator 01 at Westgate Logistics. MSG-004 awaits a receipt. Switch to Guard 01 and confirm only MSG-003 appears. Return to Operator 01, simulate delivery and expand MSG-004’s audit history. Guard 01 now sees the reply.
2. Enter a fictional message, select **Simulate lost confirmation** and send it. Choose **Retry same request** on this page. Check that only one new entry appears. Simulate failure and confirm Guard 01 cannot see it.
3. As Operator 01 post a **Site bulletin**. Simulate delivery to Guard 01 and failure for Supervisor 01. Check the two results in the audit. Guard 01 can read the bulletin and sees only their own receipt. Guard 02 has a separate site.
4. As Operator 01 at Westgate, open **Radio log**, choose **Outgoing**, select the other party and record a fictional exchange. Reload, reopen the log and check its Recorded status and timestamp.

### Preview decisions and limits

Direct chats use one peer. Operators and supervisors can publish to all other current site members. A radio exchange records direction and the other party for site members. These permission choices need review. A demo user selector stands in for authentication. The server checks demo company and site membership on requests. When access is absent at receipt time the pending delivery becomes Withheld. A retained historical conversation does not grant permission to send. Only simulated receipts change message delivery status. No real messages or radio traffic leave the machine.

This page polls every three seconds and displays server times in SAST. Drafts and pending retry keys last only while the view stays mounted. Resolve missing confirmations before leaving. If you leave, inspect the history before resubmitting. The server retains entries, audit and up to 2,000 successful command receipts in memory until restart.

### Checks

`node --test backend/scripts/communications-preview.test.mjs backend/scripts/operations-preview.test.mjs` passed 67 of 67. Seven SEC-032 cases cover unreceived messages, ambiguous sends and exact retry, another company sharing a site index, revocation at receipt, mixed bulletin outcomes, competing terminal receipts and site-scoped radio entries. JavaScript syntax checks passed.

In a separate loopback shift, Codex exercised keyboard audit expansion, retry after simulated confirmation loss, delivery and failure, role and site switching, a mixed-outcome bulletin and recording an outgoing radio exchange. Desktop, 820 px and 390 px layouts were inspected.

Acceptance still requires authenticated tenant and site enforcement, durable storage and recovery, provider integration and receipt validation, real concurrency and revocation checks, mobile testing and independent review.
