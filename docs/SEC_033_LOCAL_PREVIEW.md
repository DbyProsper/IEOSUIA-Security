# SEC-033 real-time command-centre event stream

## Site activity on DELL · 19 December 2026

Open [Live activity feed](http://127.0.0.1:53378/#stream). When port 53378 is free, run `node backend/scripts/site-stream-demo.mjs` from the repository root. Use fictional data. This shift includes the SEC-030 queues, SEC-031 response drills and SEC-032 communications on the same port.

1. Choose **Company A · Operator 1**. Follow **ALT-A-001 ↗** to its Northbank queue in a new tab. If the alert is new, claim it. Return to the live feed to see **Alert claimed**. Viewing the claim leaves the alert assigned.
2. Select **Disconnect feed**. Select **Add demo event** twice, waiting for confirmation each time. Check that the sequence stays frozen. Select **Reconnect feed**. With no other activity, **Last replay** shows **2 events** and the sequence advances by two. Filter by **Training** and then **All**.
3. Switch to **Company B · Operator 1**. Only Westgate entries should appear. Select **Responses** to see any local response drills. Filter counts cover loaded events. With more than six events, use **Load older events** to expand history.
4. Choose **Company A · Operations manager**, then **Alder Business Park**. Only that site's events appear. Change back to **Company A · Operator 1**. Alder is absent from that operator's subscription.

### Scope and checks

The server uses the alert operator roster and operations manager site assignments. Operators can follow references into their own queue. Manager feed entries have no queue action. A feed selection applies to this view. Other workspace modules have their own demo selectors. Alert and response events carry references, priority, action, actor, version and time. The feed excludes notes, incident descriptions, command keys, messages and radio logs. Sequence numbers follow publication order within the selected subscription.

The browser keeps the displayed position until all replay pages and the final ready packet validate. Scope changes start fresh. The event log and resume keys last for one server process. Separate drill journals under `.local` do not restore the stream. Real authenticated sessions, durable recovery, operational testing and original acceptance remain open.

Codex implemented and tested this preview on DELL. `node --test backend/scripts/event-stream-preview.test.mjs` passed 11/11. The full `node --test backend/scripts/*.test.mjs` run passed 442/442. Checks included borrowed cursors, idle and active revocation, a dropped replay page, out-of-order events, duplicate requests, history and unchanged alert state after replay.

In the in-app browser, the Westgate claim arrived live. An explicit queue acknowledgement and a training event replayed once each after disconnect. The synthetic response request left the alert acknowledged. The manager view expanded from six to seven events. Switching company cleared Westgate entries. Alder received its first update while the Northbank operator still saw only Northbank. Desktop and 375 px layouts were checked. The Westgate drill remains requested in this shift. Northbank's starting alert was left new for testing.

The scoped Project Manager helper was unavailable. Live PM state is unverified and no PM records changed. Independent review is pending.

## Earlier single-board preview · 15 December 2026

DELL, 15 December 2026. Codex implemented and tested this synthetic SEC-033-WEB preview. There was no independent reviewer. The configured scoped Project Manager helper was unavailable on DELL. Current PM status remains unverified and no PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-033-real-time-command-centre-event-stream) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-033--real-time-command-centre-event-stream) identify F3 Control room, high risk, with SEC-030 and SEC-004 as predecessors. Original acceptance remains open.

> Company-scoped event stream resumes after disconnect without cross-org leakage or false completion

## Try the local shift

Open [Live activity feed](http://127.0.0.1:53327/#stream). When port 53327 is free, run `node backend/scripts/event-stream-demo.mjs` from the repository root. This starts a separate shift from the communications demo on port 53326.

1. As Company A · Operator 01, check the Live badge and select **Load older events**. The initial six entries expand to seven.
2. Choose **Disconnect feed**. Select **Add demo event** twice. The visible count stays frozen. Choose **Reconnect feed** and check that the count increases by two and Last replay reads **2 events**.
3. Select Northbank Exchange. Use **Open alert queue in new tab** and claim ALT-001. The live feed receives the claim. The alert still needs acknowledgement.
4. Switch to Company B · Operations manager. Only Hillcrest Plaza is available and the replay count clears. Switch to Company A · Operations manager and select Alder Business Park for an empty feed. Add a demo event to see the first entry.

## Preview decisions

The feed shows alert and response changes and labelled training events in publication order, newest first. Times show source event times in SAST, which can differ from publication order. Private note bodies, command keys and communications are excluded. Demo samples use the first assigned site when all sites are selected. The demo sessions switch only this feed. Other workspace pages remain the original Company A simulation.

This preview uses a local server-to-browser WebSocket and history pages of six. The server signs positions for the shift, company, demo session, site filter and assigned sites. It checks access before publication and every three seconds on idle connections. The browser validates scope, sequence and duplicates before moving the cursor. Manual disconnect freezes the current view. Unexpected interruptions trigger up to three automatic reconnect attempts. Changing scope clears the old view. Reloading or leaving starts a fresh subscription. No viewing or replay operation acknowledges or resolves work.

All records and signing keys are in memory for one loopback process. The preview caps demo additions at 1,000 per shift and simultaneous subscriptions at 32. The user selector simulates roles. Production acceptance requires real authentication, revocation and company enforcement, durable MariaDB event and recovery semantics, a production WebSocket transport, load and outage testing, authenticated responsive checks and independent review.

## Checks

`node --test backend/scripts/event-stream-preview.test.mjs backend/scripts/communications-preview.test.mjs backend/scripts/operations-preview.test.mjs` passed 75 of 75 using local Node 26.14.0. Eight SEC-033 cases cover committed alert and response changes, duplicate retries, foreign cursors, overlapping site IDs, changed grants, active and idle revocation, replay of 14 missed events, pagination, invalid ordering and absence of implicit acknowledgement. JavaScript syntax checks passed.

Browser checks used separate temporary shifts on DELL. A two-event replay restored both entries once. An alert claim in another tab reached the filtered feed and the queue still required acknowledgement. Company switching, an empty site, first event, keyboard history access and desktop, 820 px and 390 px layouts were checked. Initial testing showed lost focus on demo addition and reconnect, and crowded mobile connection details. After correction, keyboard focus stayed on each action, older history received focus, the mobile layout separated the connection fields and a one-event replay succeeded.
