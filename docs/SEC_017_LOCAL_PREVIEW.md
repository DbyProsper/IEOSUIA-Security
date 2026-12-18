# SEC-017 · Clock-in and clock-out with GPS evidence

Codex implemented and tested this F2 Workforce preview on DELL on 18 December 2026. [SEC-017](PROJECT_FEATURE_INVENTORY.md#sec-017-clock-in-and-clock-out-with-gps-evidence) depends on SEC-010, SEC-013 and SEC-015. The original acceptance criterion is unchanged.

> Clock events require enrolled device, assigned shift and time; spoof/out-of-zone evidence is flagged

## Test on DELL

Open [Attendance](http://127.0.0.1:53362/#attendance). Keep the same browser and port for the enrolled handset. The checkpoint has an untouched Guard 11 shift at Northbank Exchange, Service gate, 16:00 to midnight SAST. Guard 31 has a completed example.

1. As **Guard 11 · A**, choose **Allow for this duty**. The map shows a fictional gate, a 100 m zone and a sample 30 m from the centre with ±5 m accuracy. The browser never requests your location.
2. Choose **Mock location** or **Outside zone** and **Clock in**. Expect an exception and an unchanged off-duty state.
3. Switch to **Supervisor · A**. Check the warning and device and server times. Enter a fictional review note and choose **Mark reviewed**. The original exception remains visible.
4. Return to **Guard 11 · A**. Keep **At the gate**, check **Simulate offline**, and choose **Clock in**. Refresh the same tab and select the same profile if needed. **Pending sync** should remain. Choose **Sync now** within two minutes for a fresh reading.
5. Confirm **On duty**, then choose **Clock out**. Check the two accepted events and the reviewed exception. Follow **Location privacy →** to see the audit and request your own demo readings.

To recreate the sample after the preview stops, run `node backend/scripts/attendance-demo.mjs` from the repository root. Restart clears server records and creates a fresh preview ID. The optional launcher uses the existing staffing and scheduling APIs with a simulated planning time before cutoff. It publishes one assignment per company, acknowledges other coverage gaps and returns to the computer clock before testing. Starts from 06:00 use the day shift, from 16:00 the evening shift and from 18:00 through 05:59 the night shift. The standard operations launcher leaves the roster empty.

## Scope and decisions

- The local `/api/preview/operations/attendance` endpoint reads the latest published roster including overnight carry. Guards 11 and 31 match the two existing handset owners. Active primary and activated spare handsets share the guard’s session. Signed guard submissions use the SEC-013 key, fresh nonce and an idempotency key. The original demo handsets pin an app key on the first recorded event. Revoked, lost, expired and inactive devices cannot submit.
- Clock commands bind the preview, company, site, device, assignment, publication number, consent ID, effective zone version, operation, scenario and observed device time. The server checks the shift window from start inclusive to end exclusive, eligibility, duty consent and session order. A valid, delayed start within the window retains actual times. A stale fix, future time, simulated spoof, weak accuracy, boundary overlap, outlier or outside reading creates an exception. A delayed submission received after cutoff can only produce an exception if the original assignment is still available and the other checks pass. Missing clock-outs require follow-up.
- The zone check uses fictional points and the effective SEC-010 radius. Location samples go into the shared SEC-048 store with its duty window, audit, retention and controlled disclosure. The sample contains distance, accuracy, fix time, version and classification. No raw coordinates are stored in attendance. Supervisors see attendance times and flags. Review appends a reason without granting attendance credit. SEC-018 corrections remain separate.
- The guard can hold one pending action per preview and handset in tab session storage. Actual transport failure also leaves a pending copy. Sync repeats validation and signs a fresh delivery with the same command key. Discard removes only the tab copy. SEC-047 generic clock messages without evidence remain quarantined. The demo limits each guard to 150 clock events and 100 retained location samples.
- Demo profiles, fixed GPS scenarios and in-memory storage are for local testing. Real authentication, mobile permissions, tamper-resistant GPS and time evidence, durable MariaDB sessions, protected offline storage, retention and access approval, and original runtime acceptance remain outstanding.

## Verification and review

Codex ran `node --test backend/scripts/attendance-preview.test.mjs` and `node --test backend/scripts/*.test.mjs`. All 11 focused tests, all 343 suite tests and 11 script syntax checks passed. These cover missing assignments, replay and competing clock-ins, signed requests, company separation, the six anomaly scenarios, review, offline delays, overnight cutoff, revoked devices, spare enrollment, changing consent, zone retirement and sample expiry.

In the in-app browser an initial exact-text wait for the GPS selector timed out. Its accessible combobox was present and the role-based check succeeded. Codex tested simulated spoofing, then on the refreshed build tested decline and opt-in, an outside reading at 160 m, the privacy audit, rejection of an empty review note, successful supervisor review, offline recovery after tab reload, sync and clock-out. The device time of 17:06:02 and server time of 17:06:08 SAST were preserved. Guard 11 was left off duty with consent pending.

The scoped PM helper was unavailable on DELL. The historical 11 December snapshot lists SEC-017 and SEC-017-SPEC, SEC-017-DATA, SEC-017-PERM, SEC-017-CORE, SEC-017-API, SEC-017-WEB, SEC-017-MOB, SEC-017-E2E and SEC-017-OPS as PROPOSED v1. Live status is unverified. No PM records changed. Independent review and formal acceptance remain pending. Switching demo profiles exercises the review interface only.
