# SEC-047 · Offline guard event queue and conflict resolution

DELL, 16 December 2026. Codex implemented and tested this synthetic checkpoint. The scoped PM helper was absent on DELL. The 11 December workflow snapshot lists SEC-047-MOB as PROPOSED v1. Live state is unverified. No PM record changed. Independent review and formal acceptance remain pending.

[SEC-047](PROJECT_FEATURE_INVENTORY.md#sec-047-offline-guard-event-queue-and-conflict-resolution) is F5 Mobile, critical risk. SEC-013, SEC-017, SEC-021 and SEC-026 remain prerequisites.

> Offline events retain original IDs, sequence and source timestamps; reconnect replays safely with visible conflicts

## Walkthrough

Open [Offline queue](http://127.0.0.1:53342/#offline) below Site map. A separate fresh instance can be started from the repository root with `node backend/scripts/operations-preview.mjs` when port 53309 is free. Open [the default preview](http://127.0.0.1:53309/#offline).

1. As **Guard · A**, select **Incident report** and **Clock-in**. Expand **Event details**. Reload and compare the IDs, sequence numbers and original device times.
2. Select **Second event first** and **Reconnect & sync**. The missing sequence stops the batch. Both events stay queued.
3. Select **Lose first receipt** and reconnect. The server records the first event but the browser deliberately ignores that response. Reconnect again using **In sequence**. Expect two server receipts and an empty device queue. Compare the original IDs and timestamps. The clock-in lacks evidence and needs review.
4. As **Supervisor · A**, use **Keep as evidence** or **Exclude event**. Expand the record to see the original result and separate review. Return to **Guard · A** and reconnect to see the decision. Try two scans at the same checkpoint or two SOS drills.
5. To test revocation last, queue an event as **Guard · B**. As **Supervisor · B**, expand **Demo device settings** and revoke the demo handset. Return to Guard B and reconnect. The upload is blocked and the event remains on the device. Revocation lasts for this server instance.

## Contract and boundaries

- This is a phone-width browser simulation in the DELL preview. Flutter and Dart were unavailable and the mobile directory contained only a placeholder. The local server must serve the workspace on initial open and reload. Once open, guard capture writes to IndexedDB without an upload. Reconnection is manual. The demo profiles simulate authorization. No real account, GPS, scan credentials, emergency alert or dispatch is involved.
- A browser transaction assigns a UUID, per-device sequence and source timestamp to each sample. The local queue is scoped to origin, shift, guard, handset and site. Reconnect reads enrollment and submits events individually to `/api/preview/operations/offline-sync`. Only a matching receipt removes the exact local envelope. A lost response leaves the same ID available for retry. The server rechecks shift, owner, role, company, site and enrollment, rejects different content for an existing ID or key, and refuses gaps and reused sequences.
- The server appends a separate decision to a conflict using optimistic version checks. Neither decision grants credit. Received events are demo transport receipts only. Missing clock evidence, backward device times, clocks over one minute ahead, additional scans of the single checkpoint and additional SOS drills trigger review. A duplicate upload of the identical SOS envelope reuses the original receipt.
- Demo choices include 24-hour enrollment, at most 150 events and 600 remembered commands per handset. Restart loses in-memory server records and creates a different shift. Old browser queues are isolated and cannot replay into a new shift. Clearing browser data loses unsent samples. Browser storage is for synthetic data only.
- Acceptance still requires Flutter Android and iOS integration tests, authenticated device and shift binding, secure storage, actual domain validation, durable MariaDB transactions and outbox, rollback and crash recovery, controlled reconnect testing, approved emergency fallback and independent review.

## Verification

All 195 backend script tests passed, including nine SEC-047 tests. Five scripts passed syntax checks. At 1440, 820 and 360 px, browser testing covered keyboard capture, reload, sequence gaps, lost receipts, both supervisor decisions, repeated scans, organization changes and revoked uploads. The original event ID and millisecond source timestamp matched after reload and delivery. The first revoked view still offered Go offline. Codex replaced it with Check enrollment and verified the blocked view and repeated SOS drill path. A fresh user instance starts empty.
