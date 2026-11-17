# SEC-001 separate design-readiness proposal

2026-11-17, Africa/Johannesburg. PROPOSED L1 coordination document, authored by Security lead Codex chat `01a1e917-3e17-79a3-bee4-3cf78d949a5a`; no independent review or owner policy decision is claimed. Applies only to SECURITY_OS / PM project `8cf0a2c0-02e2-59b7-ae30-00857be3b495` and planning defect `SEC-001-PLAN-DEFECT-001`.

## Verified first-cycle state

Scoped execution-state read on this date: policy `f1e2112e-1f55-4409-8254-90365881f246` ACTIVE; job `db332bd1-f3e6-43f3-b9b0-9c7c449755eb` FAILED; retry_count 1; resources_open 0. Original task remains unaccepted. These results supersede the initial PROPOSED snapshot in the earlier readiness audit; that audit is historical.

Preserve all three original receipts:

| Phase | Outcome | Receipt SHA256 |
|---|---|---|
| Initial implementation | PASS (artifact structure only) | `de2cb566b6bceb1a9f1bc15a715ebf90e237ecbb5d87740e60ec8a43e2088abf` |
| Independent review | FAIL (source provenance finding; runtime acceptance outstanding) | `5cf1cce9363eedadf96a06eff3885a7bc5872df25151ca0756752f1698fc3c5d` |
| One correction implementation | FAIL (Malformed or duplicated contract examples) | `60ade7672d9d28d147d0530bc7b235321083f623c05c522d5bcac5620bed18ad` |

Supervisor subsequently reports the original artifact's declared baseline commit equals its containing candidate commit's parent, so the provenance finding may reflect a baseline/candidate distinction rather than wrong source. Supervisor also reports an independently reviewed, staged infrastructure fix and 11 focused passing tests, not installed or repinned. This lead has not independently inspected that fix; neither report overturns a receipt, admits a new attempt or grants artifact acceptance. Do not require an artifact to name its own future containing commit; bind baseline identity inside the artifact and the containing candidate commit/hash in the external controller/review receipt.

## Preserved acceptance and dependency cycle

SEC-001-SPEC source item `7185992c-528e-5066-a11b-537dedf62b7b` retains acceptance:

> An org can create branches; every list and mutation is bounded by resolved org and branch scope

Required evidence remains:

> Approved business-rule/state matrix plus 3 positive and 3 adversarial examples; verified actual behavior and company-scope evidence; signed reviewer decision before Accepted

Source task graph remains SPEC -> DATA and PERM -> CORE -> API -> WEB; E2E depends on API and WEB; OPS depends on E2E. Full SPEC acceptance requires behavior that depends on downstream implementation. Do not delete edges, mark SPEC Accepted or reinterpret missing runtime evidence as a documentation pass.

## Proposed checkpoint and decision record

Introduce a separate design-readiness record only after explicit governance disposition. Suggested states are DRAFT, REVIEW_PENDING, DESIGN_READY, REJECTED and INVALIDATED. These are proposed checkpoint states, not new original-task workflow states. DESIGN_READY means a particular contract is usable for an explicitly approved next design/development slice; it means neither product acceptance nor execution permission.

Each record should bind project/task/source item, source package hash/revision, baseline commit, exact artifact path/content hash, candidate commit, implementation receipt, distinct reviewer identity/receipt, unresolved decisions, permitted use, approval actor/time and invalidation conditions. Preserve the previous record on revision; a changed artifact, relevant source rule or revoked approval invalidates readiness until reviewed again.

Checkpoint review must establish:

1. Original criteria and IDs are unchanged, baseline/candidate provenance is reconciled, and artifact structure/example IDs validate without duplication.
2. Actor-by-operation and organization/branch scope rules, state transitions, exceptions, concurrency and safe errors are explicit. Onboarding authority, owner bootstrap, exceptional platform-admin access, branch lifecycle and revocation policy are resolved or expressly excluded from permitted use.
3. At least three positive and three adversarial examples have concrete expected evidence. Proposed examples remain NOT_EXECUTED until actual runtime tests exist.
4. A reviewer distinct from the implementer signs the exact artifact decision, lists remaining runtime/integration/policy evidence and grants no original-task acceptance.

After a valid checkpoint, the supervisor/governance reviewer must still approve how dependency eligibility is evaluated without altering the source DAG: an explicit, audited exception for exact downstream tasks could reference DESIGN_READY while leaving the SPEC unaccepted. That exception is only a proposal. Until it is approved and supported by PM/controller enforcement, no downstream task becomes eligible through this document. Runtime would additionally require a separate admitted runtime capability, which is currently held.

## Next steps and stop conditions

Current eligible work is local planning and supervisor reconciliation. The exhausted job must not be reset, duplicated or retried through a different policy/route. Any later artifact correction requires a separately recorded bounded authorization, exact changed infrastructure admission/pins where applicable, retained failure lineage and a fresh independent review. This document issues none of those actions.

Recommended supervisor handoff: reconcile baseline/candidate provenance and malformed example evidence; decide and record the separate checkpoint semantics; independently review the exact infrastructure revision before installation/admission; then determine whether any fresh bounded artifact attempt is authorized. Retain the prior FAILED job and receipts throughout.

After any future artifact PASS, continue to hold original acceptance until actual behavior, company-scope and integration evidence satisfy the original criteria and a distinct reviewer signs. Product runtime, installs, live services, real data and deployment remain on hold. No human contribution is attributed to Prosper, Jabulani or Lufuno by this proposal.
