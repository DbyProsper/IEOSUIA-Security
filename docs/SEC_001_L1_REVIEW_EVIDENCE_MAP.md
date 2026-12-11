# L1 design review evidence map

2026-11-17. Prepared by Security lead Codex chat `01a1e917-3e17-79a3-bee4-3cf78d949a5a`. Coordination only; reviewer findings/decision pending. No original task acceptance, DESIGN_READY adoption, dependency exception or runtime authority.

Frozen review target: `docs/SEC_001_L1_DATA_PERMISSION_DESIGN.md`, SHA256 `042f204a3c85efef529f31a63e145774379dec7d94f7ca7a5c15bf89bb949a39`. The target is an uncommitted file based on repository HEAD `1612c61d685e359d9233b7ec1c1a7abf0e79a093`; that commit does not contain the new target. Do not substitute HEAD for its content hash. No change was made to the target while preparing this map.

Work order: `9dcfd5c7-42a4-4440-8d9a-9a6d49712128`, verified version 2, open, ownerReview pending. Source package `974c827d10917c9299a77e2d959f26ed245ecc18617aff37595120fcf6ba3e1c`; import revision `aab45c59797305079d2b0b60ab76ddc331b3f97d7f2b55016a716e4e44735eb7`; source plan SHA256 `357c7b788b3172fabffc34850f8daafc41ffdf322c72db2333f728c845f593d0`.

## Review-to-evidence mapping

| Review topic | Target section / design examples | Required later evidence, currently absent |
|---|---|---|
| Tenant keys and foreign ownership | MariaDB schema candidate; DATA-A2 | Disposable MariaDB composite FK/check refusal and rollback receipts |
| Normalization/uniqueness | Schema code rules; DATA-P1/A1 | Pinned collation/version and concurrent duplicate creation outcomes |
| Concurrency and atomic evidence | Transactions/lifecycle; DATA-P2/A3 | Version race, audit/outbox failure rollback, no success on failed commit |
| Lifecycle and retained history | Lifecycle table; DATA-P3 | Approved E4 policy, transition denials and retained DB evidence |
| Actor and branch scope | Actor matrix; PERM-P1/P2/P3/A1/A3 | Automated allow/deny, scoped paging/counts, no role/body escalation |
| Revocation and stale permissions | Transaction/revocation rules; PERM-A2 | Serialized revoke/write tests; expired membership/cursor/replay handling |
| API/error behavior | Scoped REST and errors | Actual 2xx/4xx/5xx contracts, request IDs and foreign/missing equivalence |
| Governance exclusions | E1..E5 and handoff | Attributable policy disposition, exact permitted use, no implied owner grants |

All referenced cases are proposed and NOT_EXECUTED. This map is not a test receipt. No database, app, framework, external provider or model worker was run for this work.

## Correction workflow after findings arrive

1. Record reviewer identity, review timestamp, exact frozen target hash and each concrete finding with severity and affected contract. Distinguish technical defects from unresolved policy exclusions; do not label exclusions approved.
2. Retain the original reviewed bytes/hash, original review findings and earlier failed worker receipts. Corrections must be a new revision with a before/after trace and new hash, never an overwrite of failure evidence.
3. Check each correction against scope, composite keys, actor operation rules, lifecycle/replay outcomes and the original source acceptance. Add or revise proposed cases where the failure mode changes; do not mark cases executed.
4. Request review of the corrected exact revision through the authorized supervisor route. No consumed worker capability may be reused. Independent L1 design approval is distinct from artifact-worker PASS and original engineering acceptance.
5. Update the same work order with exact revision/hash and reviewer disposition, leaving original DATA/PERM/SPEC workflows and DAG untouched. Runtime remains HOLD.

Initial findings register was empty at snapshot creation. Later review `/root/execution_review` returned NEEDS_CORRECTION_DESIGN_ONLY: SEC-L1-REV-001 (editable code permits prohibited reuse) and SEC-L1-REV-002 (grant version missing). Original reviewed bytes and exact findings are now preserved under docs/reviews. Revision 2 proposes immutable codes/name-only edits and positive grant version compare/increment rules, plus DATA-A4/DATA-A5/PERM-A4. Both corrections await independent rereview; no finding is independently closed by author assertion. Current next action: rereview the exact corrected artifact and reconcile E1..E5 exclusions. Original task acceptance and runtime remain held.
