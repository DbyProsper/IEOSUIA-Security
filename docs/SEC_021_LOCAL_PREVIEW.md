# SEC-021 · QR and NFC checkpoint verification

Codex implemented and tested this local preview on DELL on 19 December 2026. [SEC-021](PROJECT_FEATURE_INVENTORY.md#sec-021-qr-and-nfc-checkpoint-verification) follows SEC-020, SEC-013 and SEC-017. The original acceptance criterion is

> Accepted scan binds device, guard, shift, checkpoint and time; replay/out-of-site is detected

## Test on DELL

Open [Checkpoint scanner](http://127.0.0.1:53366/#scans) in the in-app browser. Keep using the browser that clocked in. Select **Guard 11 · A**. If prompted, choose **Open attendance →**, **Allow for this duty**, **At the gate**, **Clock in** and **Open checkpoint scanner →**.

1. North perimeter starts at four of six. At **Service gate**, choose **Copied proof** and **Scan QR code**. Check the rejection and unchanged count.
2. Choose **Current checkpoint** and **Scan QR code**. Confirm that **Courtyard** is next and the count reaches five.
3. Choose **NFC tag**, check **Simulate offline** and select **Read NFC tag**. Progress stays at five until you choose **Sync now** within two minutes. Check for **Patrol complete**.
4. Switch to **Supervisor · A**. Expand a recorded receipt and compare its assignment, clock-in, checkpoint and capture and receipt times. Check **Shift patrols →** for the completed patrol.

After shutdown or when the seeded assignment ends, start a fresh demo from the repository root and reload the page. Restarting resets the synthetic records on this port.

```powershell
node backend/scripts/checkpoint-scans-demo.mjs
```

## Scope and decisions

- The local `/api/preview/operations/checkpoint-scans` endpoint uses the published roster, an accepted clock-in on the enrolled demo handset and the route version assigned to the patrol. The guard signs submissions with the browser app key. Supervisors can read receipts. The two participating patrols require scanner verification for new stops.
- Company A supports simulated QR and NFC. Company B supports QR only. The demo shares QR credentials with the mock adapter. NFC has separate synthetic tags. Wrong-site, wrong-route and earlier-shift scenarios present mismatched claims. Copied proof is a simulated validator result. The server also detects reuse of a consumed capture ticket. Identical resubmissions with the same command key return the original receipt.
- Each ticket lasts five minutes. A capture may arrive up to two minutes late with at most five seconds of forward clock skew. Pending scans keep their original checkpoint. One pending copy per guard and shift is held in this tab's session storage. A verified stop updates the patrol, route history and SLA evaluation. The demo limits each patrol to 200 receipts and retains up to 1,000 tickets per instance.
- These are local preview choices. No physical camera, NFC hardware, real location, live credential provider or production identity is used. Native mobile integration, durable storage, real-world proof validation and original runtime acceptance remain open.

## Verification and review

All seven tests passed with `node --test backend/scripts/checkpoint-scans-preview.test.mjs`. They cover completion and linked receipts, invalid credentials and context, replay and command conflicts, late and out-of-order delivery, access checks, revocation and a QR-only device. All 371 tests passed with `node --test backend/scripts/*.test.mjs`. Eleven JavaScript modules passed syntax checks.

In the in-app browser, Codex clocked in both demo guards. A copied QR left Warehouse circuit at two of five. A pending scan survived reload and advanced the count to three after sync. The supervisor saw both receipts and the patrol register matched. Testing exposed a return link that selected a guard after supervisor review. After the fix the link retained the supervisor role. A wrong-site NFC scan left North perimeter at four of six. Switching methods preserved the selected scenario. After resizing the scanner illustration, the phone and desktop layouts showed no horizontal overflow.

The scoped PM helper was unavailable on DELL. The 11 December snapshot lists SEC-021 and SEC-021-SPEC, SEC-021-DATA, SEC-021-PERM, SEC-021-CORE, SEC-021-API, SEC-021-MOB, SEC-021-INT, SEC-021-E2E and SEC-021-OPS as PROPOSED v1. Live status remains unverified. No PM records changed. Codex exercised the demo profiles. Independent review and formal acceptance remain pending.
