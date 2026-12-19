# SEC-022 · Patrol execution and progress tracking

Codex implemented and tested this local preview on DELL on 19 December 2026. [SEC-022](PROJECT_FEATURE_INVENTORY.md#sec-022-patrol-execution-and-progress-tracking) follows SEC-020 and SEC-021. The original acceptance criterion is

> Patrol can start, record checkpoints and finish; missed checkpoints remain visible

## Test on DELL

Open [Patrol execution](http://127.0.0.1:53367/#runs) in the same in-app browser. Choose **Guard 11 · A**. On a fresh shift choose **Open attendance →**, **Allow for this duty**, **At the gate**, **Clock in**, then **Open patrol execution →**.

1. Choose **Start patrol** on North perimeter. The timeline should highlight Main gate and show zero of six recorded.
2. Select **Current checkpoint** and choose **Scan QR code**. Check the count, time and next stop. Try **NFC tag** at West fence.
3. To test delayed delivery, select **Simulate offline** before a read. Progress should wait for **Sync now**. Sync within two minutes.
4. To test completion, record all six stops. The ring reaches 100% while the patrol is still in progress. Choose **Finish patrol**. Open **View shift register →** to confirm the result.
5. To test the alternative outcome on an active patrol, expand **End patrol early**, enter a reason and choose **Finish as incomplete**. This ends that run. All unvisited stops should show **Missed**.
6. Switch to **Supervisor · A** to review the timeline, missed stops and receipts. An open visible supervisor view refreshes every five seconds. Company B has its own five-stop Warehouse circuit and a QR-only handset.

Each demo company has one scheduled run in this fixture. After shutdown, or for a new duty or another attempt, start a fresh instance from the repository root and reload. Restarting resets the synthetic records on this port.

```powershell
node backend/scripts/patrol-runs-demo.mjs
```

## Scope and decisions

- The separate SEC-022 shift starts PAT-001 and PAT-002 at zero. SEC-021 retains its own partially recorded shift on port 53366. Both use the same route, attendance, device and checkpoint verification modules.
- `/api/preview/operations/patrol-runs` checks the assigned company, site, guard, shift, route version, enrolled handset and accepted clock-in. Start and finish use signed, revision-checked commands with idempotent receipts. Start and active progress share the register status **In progress**. Supervisors have read-only access to the assigned patrol.
- Only verified SEC-021 scans advance the timeline. Each run follows its assigned SEC-020 route version. Unrecorded stops are pending until closure. Finishing early requires a reason of up to 160 characters. The server retains missed IDs, and a late offline delivery cannot change that result. Incomplete runs stay outstanding in the register, handover and SLA source. A lost duty prevents further guard actions. Finish before clocking out.
- The preview uses simulated QR, NFC and location evidence, a tab-local pending scan and in-memory server records. It does not establish physical presence, production authentication, durable storage, native mobile support or real provider validation. SEC-023 escalation handling and original runtime acceptance remain separate.

## Verification and review

All six SEC-022 tests and seven SEC-021 tests passed together. All 377 tests passed with `node --test backend/scripts/*.test.mjs`. Coverage includes concurrent starts, lost replies, conflicting command keys, repeated scans, explicit finish, partial closure, delayed sync, a stale finish, mid-run route publication, guard duty, company isolation and supervisor restrictions.

In the in-app browser Codex checked Warehouse circuit at desktop and phone widths. An offline scan survived reload and advanced progress only after sync. A blank early-close reason was refused. Five recorded stops required an explicit finish, then the register showed **5 of 5 Complete**. On a separate temporary shift, one NFC read and early closure left **1 of 6 Incomplete**. The supervisor view updated automatically with five missed stops and the reason. The result persisted through reload. The main preview has Guard 11 clocked in and North perimeter scheduled at zero.

The scoped PM helper remained unavailable on DELL. The 11 December snapshot lists SEC-022 and SEC-022-SPEC, SEC-022-DATA, SEC-022-PERM, SEC-022-CORE, SEC-022-API, SEC-022-WEB, SEC-022-MOB, SEC-022-E2E and SEC-022-OPS as PROPOSED v1. Live status is unverified. No PM records changed. Codex exercised both demo roles. Independent review and formal acceptance are pending.
