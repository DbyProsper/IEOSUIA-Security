# SEC-013 · Device enrollment and revocation

Codex implemented and tested this local F1 Workforce preview on DELL on 17 December 2026. [SEC-013](PROJECT_FEATURE_INVENTORY.md#sec-013-device-enrollment-and-revocation) depends on SEC-002 and SEC-003. Original acceptance remains open.

> Revoked device cannot upload new protected field events; all enrollments have owner and expiry

## Test on DELL

Open [Device enrollment](http://127.0.0.1:53358/#devices) in the in-app browser. Use fictional data. To start a fresh preview after the server stops, use the repository root.

```powershell
node -e "import('./backend/scripts/operations-preview.mjs').then(m=>m.startOperationsPreview(53358))"
```

1. As **Guard · A**, choose **Spare handset A**. Try **Missing attestation** and **Request enrollment**. Verify denial, choose **Passed** and request again.
2. Select **Supervisor · A**. Check Guard 11, choose a guardian and access period, then **Approve enrollment**. Check the expiry and blocked uploads. Rejecting instead requires a new request.
3. Return to **Guard · A** in this browser. Choose **Activate handset → Open offline queue → Incident report → Reconnect & sync**. Check the receipt.
4. Choose **Go offline → Checkpoint scan**. Leave the scan queued. Follow **Device enrollment →** and **Report lost**. Enter a demo reason and confirm. Uploads stop on loss.
5. Choose **Company admin · A → Revoke device**, enter a demo reason and confirm. Expand the transitions in **Device history**. Switch back to **Guard · A** and open the offline queue. **Check enrollment** should show the block and retain the queued event. **Supervisor · A · Spare** should see only the earlier receipt.
6. Guard profiles for Guard 11 and Guard 31 link to the matching primary handset. Suspending the owner blocks new access, including delivery retries. Employment eligibility by itself cannot reactivate a lost or revoked device.

## Scope and verification

- Each company has one linked guard, a pre-enrolled demo handset and a spare. The primary expires after 24 hours and pins its browser key on the first accepted signed upload. This first-use shortcut is for existing synthetic queue fixtures only. A spare binds its key when requesting enrollment. The 10-minute approval window and 1, 7 or 30 day terms are demo choices. An approved challenge lasts until activation, loss, revocation or enrollment expiry. Times display in SAST.
- The local `/api/preview/operations/devices` and `/offline-sync` handlers share device state, employment checks, versions and revocation. The app uses a non-exportable browser signing key stored in IndexedDB. Requests for enrollment, activation, protected receipt reads and uploads use P-256 signatures with a fresh nonce and a 60-second clock tolerance. A retry gets a fresh proof with the original event and command IDs. A blocked guard cannot read server event rows or replay a prior success. Supervisors retain receipts. The register and queue recheck on refresh or reconnect.
- The server holds all records in memory. Restarting creates a new shift isolated from earlier browser keys and queued samples. The profile selector simulates identity and the device check is a test input. No physical device, native attestation, authenticated user, live event or database is involved.
- Run `node --test backend/scripts/devices-preview.test.mjs` and `node --test backend/scripts/*.test.mjs`. All 11 focused tests passed. Coverage includes foreign scope, owner suspension, revoked actors, copied challenges, changed payloads, missing or compromised checks, duplicate registration, competing decisions, nonce reuse, clock skew, expiry, lost replies and revoked offline replay. The first full run passed 295 of 299. Four SEC-050 tests failed because their recovery drill used unsigned uploads. The drill now signs its seed, replay and readback. All nine readiness tests passed. After adding a primary key binding test, the full suite passed 300 of 300. Changed JavaScript passed syntax checks.
- Codex tested the missing attestation denial, approval, reload and activation, signed delivery, loss and revocation in the in-app browser. After restarting the updated server, Codex checked the Guard 31 profile link and repeated the company B flow. The guard retained a blocked scan while the supervisor saw the earlier receipt. Company A's spare remains ready to test.

## Remaining gates

The private PM helper was unavailable on DELL. The 11 December snapshot lists SEC-013 and SEC-013-SPEC, SEC-013-DATA, SEC-013-PERM, SEC-013-CORE, SEC-013-API, SEC-013-WEB, SEC-013-MOB, SEC-013-E2E and SEC-013-OPS as PROPOSED v1. Current PM state is unverified. No PM records changed. Independent review and original acceptance remain pending.

Production work includes authenticated company and site permissions, arbitrary eligible guard assignments, approved device policy, native mobile attestation and key custody, secure replacement, durable MariaDB audit and replay controls, enforcement across all protected field endpoints, recovery tests and operational sign-off.
