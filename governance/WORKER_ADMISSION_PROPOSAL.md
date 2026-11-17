# Scoped worker infrastructure proposal

Status: PROPOSED. No background coding worker, scheduler, lease enforcement or independent review connector is claimed running by this document. Initial authority stays L0/L1. Package work_policy.initial_approved_budget is null. DEC-003 and DEC-012 remain execution decisions until actual configured controls and owner approval are recorded.

## Smallest implementation slice

Extend Project Manager's existing backend and persistence rather than either product backend. Add project-keyed capability, job, attempt, lease, heartbeat, evidence and review records. Preserve existing project/chat revocations and archive checks on every dispatch, heartbeat, result, retry and cached replay. A real worker connector must be verified against the supported Codex execution interface; a chat message/daily prompt alone is insufficient.

1. **Capability admission:** owner-approved immutable capability includes exact PM project and worker/reviewer IDs, real repository path and source identity, branch pattern, allowed/denied paths, permitted commands/network/environment, synthetic-data-only restriction, model/provider, explicit monetary/token/time/resource/concurrency/retry caps, issue/expiry time, revocation and audit sink. Missing or expired field denies L2. No proposed numeric cap is approval.
2. **Durable queue:** unique(project,task,source-revision,capability) dispatch key; transactional claim and outbox; explicit QUEUED/LEASED/RUNNING/REVIEW_PENDING/ACCEPTED/FAILED/EXPIRED/NEEDS_RECONCILIATION states. Each attempt is append-only, with actor and failure reason. No task is accepted by a queue receipt alone.
3. **Lease/watchdog:** atomic owner+fencing token prevents competing claims; bounded heartbeat and hard expiry enforced outside worker control. Lost heartbeat revokes mutation permission and moves task to NEEDS_RECONCILIATION. Cleanup is exact-resource, declared and verified. Restart never blindly redispatches uncertain effects.
4. **Worker adapter:** dispatch one bounded actual task with starting Git identity, capability hash, explicit acceptance/test commands and evidence sink. Verify worker/repo/path isolation, launch, timeout, resource caps, terminal process outcome and committed artifacts. Results bind project/task/attempt/capability/source hashes and include exit codes, elapsed time, measured usage, produced artifacts and unresolved qualifications.
5. **Independent review:** distinct verified reviewer with its own bounded capability examines exact source and original acceptance, tests, integration/DB/device receipts as applicable. Implementer cannot issue acceptance. Review failure remains recorded; open a linked scoped defect and require separately bounded correction. Human role assignment is not a review receipt.
6. **Reconciliation and reporting:** scheduled durable ticks reconcile queue/leases with actual source and review receipts; select only READY/dependency-and-admission-qualified tasks inside approved caps. Persist tick identity and daily aggregate reports; notify changed failures/stalls/owner decisions. Project chats retrieve their own scope; portfolio supervisor may aggregate. Idempotent notifications never substitute for real execution.

## Acceptance before enabling L2

Use synthetic tests for cross-project denial, revoked/expired capability, disallowed path/branch/command, lost heartbeat, process timeout, spend cap, duplicate dispatch, crash-after-start, restart reconciliation, conflicting results, reviewer self-approval refusal, preserved failed attempts and no DONE without accepted integration. Prove one bounded disposable worker run and separate review with immutable receipts. Confirm scheduler restart recovery and exact no-duplicate behavior. Owner then approves the concrete capability/limits; record approval identity and expiry.

## Current safe default

Hold product execution. Continue authorized source/plan reconciliation and task clarification in L0/L1. Keep integration/provider and product-policy admissions blocked until actual evidence. No staging/production, real data, live surveillance/dispatch, external messaging/payments or resource-bearing product test is authorized by this proposal.
