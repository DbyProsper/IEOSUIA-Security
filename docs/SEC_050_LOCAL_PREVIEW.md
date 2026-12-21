# SEC-050 · Security, performance and disaster recovery readiness

Codex implemented and tested the local preview on DELL on 16 December 2026. Independent review and owner acceptance remain pending. The scoped Project Manager helper was unavailable on DELL. The 11 December planning snapshot lists SEC-050 and its nine tasks as PROPOSED v1. Live status is unverified. No PM records changed.

[SEC-050](PROJECT_FEATURE_INVENTORY.md#sec-050-security-performance-and-disaster-recovery-readiness) is a critical F5 Quality requirement. SEC-041 and SEC-047 are prerequisites. The source acceptance criterion remains open.

> Synthetic cross-tenant, load, restore and failover tests meet signed release criteria before activation

## Test on DELL

For the persistent version, use the [DELL MariaDB guide](MARIADB_LOCAL_PREVIEW.md) and [open the saved workspace](http://127.0.0.1:53400/#readiness). The steps below describe the earlier standalone fixture.

Open [Readiness](http://127.0.0.1:53345/#readiness) below SLA rules. For a fresh instance, run `node backend/scripts/operations-preview.mjs` from the repository root and open [the default preview](http://127.0.0.1:53309/#readiness) if port 53309 is free.

1. As **Engineering · A**, choose **Damaged backup** and **Run five checks**. Expect 4/5, a blocked restore and no option to forward this result.
2. Run again with **Intact backup**. Expect 5/5. Expand both runs in **Audit evidence index** to compare the results.
3. Switch to **Operations · A** and rehearse the three manual incident steps in order.
4. Switch to **Security reviewer · A**. Use **Forward for decision**. To try the other branch on a later run, choose **Return to engineering** and repeat with a new run.
5. Switch to **Operations · A**, choose a hold reason and **Record demo hold**. Inspect the action receipts in the index. Owner authorization stays pending.
6. Switch to **Engineering · B**. The second company has its own history. Refresh reads the server state. Restart clears all evidence.

## How to interpret the checks

Each run uses disposable fixtures in the local Node process. Passing means the fixture behaved as expected. The preview cannot authorize or deploy a release.

| Check | Evidence and limits |
| --- | --- |
| Company isolation | The analytics handler serves an authorized report and denies another company's totals, export and source rows. It also denies a revoked profile. |
| Load shedding | Three bursts of 12 use a demo queue of eight. The fixture sheds 12 and executes 24 reports serially. The 95th percentile measures handler time only. There is no signed latency threshold. |
| Backup restore | The offline queue snapshot contains event data and command receipts. A checksum mismatch blocks import. An intact copy recovers one applied event and one evidence-only supervisor decision while current revocation still blocks the device. |
| Failover and replay | A separate in-memory handler replays the original request after simulated response loss. The check requires one event and the same receipt. |
| Provider outage | A failed mock push uses no quota. Retrying the same job consumes one unit. No message leaves the process. |

The local GET and POST endpoint `/api/preview/operations/readiness` scopes demo actions by company, site, shift, profile and run. Writes require a current version and a UUID idempotency key. History is limited to 30 runs per company. SHA-256 covers the original run evidence serialized with JSON.stringify, excluding the digest, mutable state, step count and action log. The action receipts record the profile, transition, reason, time and request ID. Switching profiles rehearses role separation. A separate person must independently review the work.

## Verification and remaining gates

All 223 backend script tests passed, including nine SEC-050 tests. Run `node --test backend/scripts/readiness-preview.test.mjs` for the focused cases or `node --test backend/scripts/*.test.mjs` for the suite. Six scripts passed syntax checks. The local browser exercise covered a damaged and intact run, all three steps, forwarding, a recovery hold, evidence expansion and an empty second company. No horizontal page overflow was observed at 1440, 820 or 360 px.

Acceptance still requires signed workload, latency, availability, recovery point and recovery time targets, authenticated access controls, durable audit and restore evidence, MariaDB recovery and separate-host failover, mobile verification, security and privacy review, closure of critical defects, on-call and rollback readiness, independent acceptance and an explicit owner decision.
