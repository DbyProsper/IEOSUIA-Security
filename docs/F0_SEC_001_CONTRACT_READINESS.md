# SEC-001 F0 contract readiness

Date: 2026-11-17 (Africa/Johannesburg). Status: L1 planning draft; not an approved SPEC, executed test, worker capability or task acceptance.

Actual author: Security lead Codex chat `01a1e917-3e17-79a3-bee4-3cf78d949a5a`. Independent reviewer: none. Prosper, Jabulani and Lufuno remain assigned roles only; no contribution or review is attributed to them.

## Source and current workflow

Repository: `C:\IEOSUIA\GitHub\IEOSUIA Security`; canonical project `SECURITY_OS`; PM project `8cf0a2c0-02e2-59b7-ae30-00857be3b495`.

The scoped private helper was read successfully on this date. PM import revision: `aab45c59797305079d2b0b60ab76ddc331b3f97d7f2b55016a716e4e44735eb7`; source package SHA256: `974c827d10917c9299a77e2d959f26ed245ecc18617aff37595120fcf6ba3e1c`.

Readback: one project, 6 milestones, 50 features, 439 tasks, 611 dependency edges, 312 API candidates, 8 shared admissions and 14 KPIs. All 495 milestone/feature/task workflows are PROPOSED. DONE tasks: 0; accepted features: 0; evidence history: empty; foreign-project entity associations: 0. Product execution, scheduler and worker/reviewer connectors remain disabled/unverified in this readback. No PM lifecycle was changed by this audit.

Source file SHA256 values at read time:

| Source | SHA256 |
|---|---|
| governance/PROJECT_PLAN.json | `357c7b788b3172fabffc34850f8daafc41ffdf322c72db2333f728c845f593d0` |
| governance/PROJECT_CONTEXT.json | `30bb91b50dced36de1c2d1081ba2f56b49621d5b53c0585295e9fcdb99fab3ee` |
| docs/ARCHITECTURE_DECISIONS.md | `3ac9acc6457f7cb00c7537137be89344567066046308943be087686433f72877` |
| docs/source/ARCHITECTURE_AND_DATA_CONTRACTS.md | `427bfd73c8d60a5653073f5c09aff3c25337f064a775a46ee4ba7e8da03ef572` |

## Original contract, unchanged

Task: `SEC-001-SPEC`; PM item: `7185992c-528e-5066-a11b-537dedf62b7b`; feature: `SEC-001`; phase: F0; module: Platform; surface: web; risk: high; actor: Product/analyst. Source dependency list is empty. Estimate is 3 hours, not a budget. Task remains L2, PROPOSED, NOT_TESTED and execution-held, with no actual implementer/reviewer receipt.

Original acceptance criteria:

> An org can create branches; every list and mutation is bounded by resolved org and branch scope

Original required evidence:

> Approved business-rule/state matrix plus 3 positive and 3 adversarial examples; verified actual behavior and company-scope evidence; signed reviewer decision before Accepted

Feature actors are `platform_admin` and `company_owner`. Other registered roles do not acquire permissions through this document. The imported API candidates for organizations/branches are proposals, not implemented endpoints.

## Proposed business-rule matrix

These are design recommendations for review, not owner-approved product policy or role grants.

| Operation or transition | Proposed contract | Unresolved decision |
|---|---|---|
| Register organization | A verified onboarding authority establishes organization identity and initial ownership atomically; no caller-selected ownership grant | Who may register, approval states, duplicate legal identifiers, and proof of initial ownership |
| Create branch | Resolve current actor organization and branch-create permission server-side; bind branch to that organization; audit successful creation | Owner versus company-admin delegation; branch name/code uniqueness and required fields |
| List/detail | Apply effective organization and permitted branch set before pagination/counts; foreign objects reveal no data | Organization-wide owner visibility and uniform foreign/missing response policy |
| Edit branch | Require current scope, explicit writable fields and expected version; refuse stale update without lost changes | Editable identifiers, branch reassignment, and ownership transfer policy |
| Deactivate organization/branch | Proposed inactive state prevents new scoped mutations; retain historical evidence; no hard delete by default | Actual state names, reactivation, handling active assignments and retention policy |
| Membership/role revocation | Re-resolve effective authorization for the next operation; stale UI/session state grants nothing | Revocation timing contract and admitted Auth/local membership boundary |

`platform_admin` must not be interpreted as implicit cross-company data access. Any exceptional support access requires an explicit policy, bounded scope and attributable audit. Company ownership is a local authorization fact, not a trusted client claim or an OIDC role string alone.

## Proposed acceptance examples (not executed)

Use wholly fictional companies A/B and branches A1/A2/B1; no real identities, registrations or addresses.

| ID | Given / action | Expected evidence after runtime admission |
|---|---|---|
| SEC-001-POS-01 | Authorized owner A creates branch A2 | Response and MariaDB readback agree on organization A; attributable audit; no B changes |
| SEC-001-POS-02 | Authorized owner A lists branches over multiple pages | Only permitted A branches and scoped counts; no B identifiers or metadata |
| SEC-001-POS-03 | Authorized A actor updates A1 at its current version | Exactly one versioned change, stable ownership and audit before/after evidence |
| SEC-001-ADV-01 | Actor A submits organization B or branch B1 in read/create/update requests | Deny with approved safe error; no foreign data or writes; DB readback unchanged |
| SEC-001-ADV-02 | Revoked A actor reuses a previously valid session to create/update | Deny on effective permission resolution; no branch mutation |
| SEC-001-ADV-03 | A actor submits a stale branch version after another accepted edit | Conflict outcome, no overwritten accepted change; attributable request evidence |

Additional planned negatives: branch-restricted actor attempts another same-company branch; forged owner field; foreign IDs in filters/pagination; missing or malformed identity; duplicate branch code; concurrent creation; failed transaction rollback; lost-response retry and mismatched idempotency fingerprint. Exact replay requirements for these administrative commands must be decided explicitly rather than inferred from financial/safety rules.

## Acceptance sequencing ambiguity

Planning defect `SEC-001-PLAN-DEFECT-001`: OPEN; local documentation identifier only, not a newly imported PM task or source dependency. Raised by the Security lead chat on 2026-11-17; proposed disposition awaits supervisor/governance review. No original acceptance has been inferred.

SPEC requires actual runtime behavior before Accepted, but `SEC-001-DATA` and `SEC-001-PERM` depend on SPEC; CORE depends on DATA and PERM. This creates an evidence-sequencing deadlock if every dependency must be Accepted before any implementation starts. A design artifact review cannot satisfy the original runtime requirement.

Recommendation: supervisor and independent governance reviewer define an explicit design-ready checkpoint separate from original-task acceptance, with an approved mechanism for bounded downstream development. Alternatively authorize a source-preserving workflow amendment with traceable decision and retained original criteria. Until that decision exists, keep the original tasks PROPOSED and preserve source edges. Do not silently treat artifact-synthesis acceptance as SPEC acceptance or unblock downstream execution.

Imported E2E and OPS tasks have L1 labels despite runtime/DB acceptance evidence. Their labels do not authorize app/database execution under the current L0/L1 scope; actual commands require the separately admitted runtime capability.

## Incremental engineering and verification plan

Every runtime step below is future work, conditional on capability and dependency/admission eligibility; no command or installation was run for this plan.

1. **Contract artifact:** reconcile actor/operation/state matrix, six examples, API candidates, field validation, scope and error rules. A future artifact-synthesis result must bind project/task/source/capability/attempt and retain unresolved decisions. Review artifact quality separately from original-task acceptance.
2. **Development foundations:** resolve PLAT-006/008 gates; approve exact repository/branch/write paths, tool versions/lockfiles, command allowlist, disposable environment, secrets policy, resource/network limits and evidence sink. Verify independent reviewer identity and exact source to review. Node presence is not a provisioned NestJS runtime; MariaDB availability remains unverified.
3. **DATA and PERM:** preserve original dependencies on SPEC. After approved sequencing resolution, design organization/branch keys, scoped constraints and version fields; rehearse fresh MariaDB migrate/seed/rollback with A/B fixtures. Implement actor-by-operation checks including revoked actors, foreign organizations and same-company forbidden branches. Real Auth integration remains blocked on PLAT-001; explicitly labeled synthetic identity fixtures cannot prove provider admission.
4. **CORE:** after DATA/PERM eligibility, implement transaction boundaries and audit/outbox behavior. Verify rollback, concurrency, duplicate-command handling, scope invariants and retained failure receipts against disposable MariaDB.
5. **API then WEB:** after CORE, reconcile/version OpenAPI and prove actual 2xx/4xx/5xx behavior with request IDs. After API, build accessible responsive organization/branch flows and verify loading/empty/error/conflict states and keyboard/focus behavior. Do not generate all imported API candidates blindly.
6. **E2E then OPS:** after API/WEB, execute authorized browser plus DB readback for positive/adversarial journeys; record every failure and correction. After E2E, provide reproducible redacted runbooks and exact hashes, independent review and required owner signoff. No original task/feature is accepted by an artifact receipt alone.

Only applicable external admissions gate each slice: Auth and development/connector/access-policy decisions matter immediately; SMS, QR, accounting and payOS remain unadmitted and must not be invoked by SEC-001. Shared admissions are gates, not newly invented task dependency edges. F0 exit still requires all original mapped feature acceptance and reviews.

## Worker coordination boundary

Supervisor reported staging queue/leases/fencing/watchdog and separate review-driver implementation with 61 passing server tests. These are attributed supervisor reports, not independently inspected Security product evidence. Supervisor also reported failed native raw loopback denial; preserve that failure and do not claim network isolation.

Proposed `artifact-synthesis-v1` limits reported by supervisor: exact task-contract JSON artifacts in isolated task worktrees; two jobs globally, one per project; four implementations/eight reviews per UTC day; implementation/review wall caps 15/10 minutes; one confirmed correction retry; seven-day expiry. This message does not supply an issued capability ID/hash, exact approved branch/paths, issue/expiry timestamps or complete token/cost/resource limits. Do not synthesize missing approvals from these proposed numbers.

Commands and product runtime remain held. Before dispatch, inspect the actual admitted capability and connector receipts, distinct reviewer controls, durable lease expiry/recovery and exact artifact schema/path. This lead has created planning documentation only; no background product worker or original task completion is claimed.
