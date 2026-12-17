# SEC-011 · Guard staff profiles and employment state

Codex implemented and tested this local F1 Workforce preview on DELL on 17 December 2026. [SEC-011](PROJECT_FEATURE_INVENTORY.md#sec-011-guard-staff-profiles-and-employment-state) depends on SEC-003. The original acceptance criterion remains open.

> Each guard has one local staff identity per company; terminated guards lose new shift/device authorization

## Test on DELL

Open [Guard profiles](http://127.0.0.1:53356/#staff) in the in-app browser. Use fictional data only. If the preview has stopped, run the following from the repository root. Restarting resets the server's in-memory data.

```powershell
node -e "import('./backend/scripts/operations-preview.mjs').then(m=>m.startOperationsPreview(53356))"
```

1. Choose **HR · A**, filter by **Applicant** and select **Guard 14**. Try **Activate** with a demo reason. The server should ask for a qualification and document check.
2. Choose **Edit profile**, select **Patrol**, tick **Required documents checked** and **Save changes**. Choose **Activate**, enter a reason and confirm. **Check shift** and **Check device** should both show **Eligible**.
3. **Suspend** the guard with a reason. Both checks should show **Blocked**. **Reinstate** the guard to restore eligibility. **Terminate** is final in this demo. Check both decisions again and expand **Profile history**.
4. Choose **+ Add guard** and reuse `DEMO-014` with another display name. The company must reject a second identity even after termination. Switch to **HR · B** to see the separate company directory.
5. For the linked example, suspend **Guard 11** in A. Open **Leave & availability** as a North reviewer and look for **Staff inactive**. In **Offline queue** as **Guard · A**, reconnect to see uploads blocked. Reinstate Guard 11 and choose **Check enrollment** to reconnect. A separate device revocation still applies.

## Preview boundaries

- `/api/preview/operations/staff` scopes HR and company admin actions by demo company. The server assigns a stable staff ID per company and normalized fictional person reference (`DEMO-001` through `DEMO-999`). Different references can represent different people with the same name. No identity verification or personal documents are involved.
- This preview requires a qualification and a checked document flag for active employment. Decisions check current employment only. They create no shift, credential or device enrollment. Record versions, request keys and timestamped receipts protect the demo against stale changes and duplicate submissions. Each company holds up to 50 records. After 100 history entries only suspension and termination can add entries.
- SEC-039 uses the six original A roster aliases. A suspension or termination affects availability from today in SAST and invalidates outstanding branch reviews. Published assignments remain on record. SEC-047 checks the employment of Guard 11 in A and Guard 31 in B on server contact. An offline handset learns of changes on reconnect. New applicants have no preassigned duties or handset.

## Verification and open work

All 8 focused tests and all 280 script tests passed. Changed JavaScript files passed syntax checks. Run `node --test backend/scripts/staff-preview.test.mjs` or `node --test backend/scripts/*.test.mjs`. The first focused run passed 7 of 8. A leave test omitted the required `acknowledged: false` field, which produced a validation error (400). Correcting the test request confirmed the expected stale review rejection (409).

Codex tested the HR company switch, duplicate rejection, incomplete activation, profile editing, activation, suspension, leave calendar, blocked reconnect, reinstatement, reconnection, termination and both eligibility checks in the in-app browser. The blocked result initially used a green background. Codex corrected it and checked the red result after reload. Guard 11 is active again. Training guard (`DEMO-099`) is a terminated example in this session. Guard 14 remains an applicant.

The scoped Project Manager helper was unavailable on DELL. The 11 December snapshot lists SEC-011 and SEC-011-SPEC, SEC-011-DATA, SEC-011-PERM, SEC-011-CORE, SEC-011-API, SEC-011-WEB, SEC-011-E2E and SEC-011-OPS as PROPOSED v1. Current PM state is unverified. No PM records changed. Distinct independent review and formal acceptance remain pending.

Further work includes authenticated company membership, durable MariaDB uniqueness and audit records, licence and expiry checks under SEC-012, enforcement at actual shift assignment and device enrollment, automated browser coverage and rollback evidence.
