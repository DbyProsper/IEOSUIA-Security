# SEC-043 · IEOSUIA QR integration adapter

Web checkpoint on DELL, 16 December 2026. Implemented and tested by Codex. Independent review and formal acceptance remain pending. The configured Project Manager helper was missing on DELL. The 11 December snapshot lists SEC-043-WEB as PROPOSED v1. Current PM state remains unverified and no PM records changed.

[SEC-043](PROJECT_FEATURE_INVENTORY.md#sec-043-ieosuia-qr-integration-adapter) is F4 Integration, medium risk. SEC-021 remains a prerequisite for acceptance.

> QR verification uses supported API/contract and rejects unknown/revoked credentials

## Walkthrough

Open [QR credentials](http://127.0.0.1:53338/#qr) under Patrols in the operations sidebar. To start a separate preview from the repository root with port 53309 free, run `node backend/scripts/operations-preview.mjs` and open [the default preview](http://127.0.0.1:53309/#qr).

1. As Company admin · A, select **North perimeter · 06 · Unissued**. Choose **Issue credential**, **Verify candidate** and **Activate credential**.
2. Switch to Guard · A. Simulate the current credential and then the **Copied badge** sample. Expect one valid result and a rejection. Expand the history rows to see the handset, credential, shift and request references. Try unknown, invalid signature, expired, other route or company, stale offline and outage samples.
3. Switch back to Company admin · A. Choose **Revoke credential**, select a reason and confirm. Issue and activate a replacement. Guard · A can select the previous credential and verify that it remains revoked.
4. Switch to Company admin · B. Only Warehouse circuit and Retail floor walk are listed. Guard · B has Warehouse circuit only.

## Boundaries

- The same-origin `/api/preview/operations/qr-adapter` route uses the explicit mock-v1 contract. External status is `BLOCKED_EXTERNAL`. There are no real credentials, QR images, cameras or external calls. The mock signs synthetic fields in memory with an ephemeral HMAC key. The eight-hour lifetime is a preview choice. Expiry is checked on the server. Refresh the display after time passes.
- Demo profiles are selectable and provide no authentication. The server scopes QR records by company and guards by assigned route. Guard history contains only that profile's checks. The initial active credentials are labeled demo setup. Administrators issue, verify, activate and revoke. A replacement requires revocation. The server checks actor, shift, checkpoint version and request fields. Repeating an identical command key returns the original receipt with current state. Browser recovery keys last until reload. Restarting the server clears the preview.
- Each current scan simulates a fresh presentation. The copied sample reuses the last accepted presentation or fails if none exists. This exercises a simulated replay rule. Actual detection of copied images is unverified. A check cannot establish physical presence or advance a patrol. Rejections are recorded as completed checks with a reason. The preview caps stored commands at 500 per company plus remaining revocations.
- Outstanding acceptance work includes the approved IEOSUIA QR sandbox and supported contract, authenticated identities and devices, SEC-021 field evidence and offline synchronization, durable MariaDB constraints, audit and recovery, Flutter device checks and independent review.

## Verification

The first backend scripts run passed 157 of 158 tests. The response field assertion omitted the public expired flag. The corrected assertion checks the exact field list and the flag. All eight QR tests then passed, followed by all 158 backend scripts tests. Five changed scripts passed syntax checks.

Codex checked the browser at 1440, 820 and 360 px. Checks included keyboard issuance and activation, focus on revocation reason and cancellation, valid and copied samples, history expansion, company switch and rejection after revocation. After correcting the step list layout and retaining the selected sample, Codex rechecked the desktop view, issued a replacement, confirmed the old credential was still rejected and verified a stale offline rejection. A separate local instance preserved the initial state for user testing.
