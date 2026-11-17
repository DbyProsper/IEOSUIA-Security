# Engineering kickoff

Planning baseline: 50 features; 439 engineering tasks; 611 dependency edges; 2274 provisional engineer-hours. Accepted features 0, DONE tasks 0, actual effort unknown. This is not a delivery date or approved execution budget.

## Phase F0

- SEC-001: Organization registration and branch structure. Prerequisites: None. Acceptance: An org can create branches; every list and mutation is bounded by resolved org and branch scope.
- SEC-002: Identity federation and user mapping. Prerequisites: SEC-001. Acceptance: IEOSUIA Auth subject maps to exactly one authorized local identity per issuer; deactivation blocks new requests.
- SEC-003: RBAC and site-scoped permission engine. Prerequisites: SEC-001, SEC-002. Acceptance: Role and site scope are checked server-side for every read/write; forged site IDs are denied.
- SEC-004: Audit trail and evidence retention. Prerequisites: SEC-003. Acceptance: Every privileged change emits immutable attributable audit evidence; unauthorized export and purge are denied.
- SEC-005: Tenant settings and feature flags. Prerequisites: SEC-003. Acceptance: Company settings apply only to that company; unsafe features default disabled and changes are auditable.
- SEC-006: Background jobs and notification outbox. Prerequisites: SEC-003, SEC-004. Acceptance: Each scheduled message is idempotent, retryable, dead-lettered and traceable by company.

The earliest dependency-free F0 candidate is SEC-001-SPEC; it remains PROPOSED, not execution-ready. SPEC/DATA/PERM/CORE/API/WEB specify L2; SEC-001-E2E and SEC-001-OPS carry L1 source labels, which do not override the current prohibition on product/runtime/database execution. Their original task evidence/review requirements remain in PROJECT_PLAN. See [SEC-001 contract readiness](F0_SEC_001_CONTRACT_READINESS.md) for the scoped readback, proposed contract cases, acceptance-sequencing ambiguity and conditional implementation/test plan.

| Candidate | Responsible functional role | Estimate | Task dependencies |
|---|---|---|---|
| SEC-001-SPEC | Product/analyst | 3h | None in task graph |

## Admission sequence

PLAT-008: verify PM import, identity, workflow and genuine worker connector. PLAT-006: repositories, branch controls, CI/code owners, scans, disposable database test infrastructure, secrets. PLAT-007: owner-approved product/privacy/security/financial/safety/release policy. PLAT-001–005: independently verify Auth, SMS, QR, Invoices/Accounting and optional payOS contracts and sandbox evidence. The eight shared admission records have no engineering-task edges in the supplied DAG; treat them as separate execution/admission gates without inventing source dependency edges.

## Environment and baseline

Repository folders and governance documents do not establish an engineering runtime. No product dependencies, application scaffold, database, CI pipeline or tests have been installed/executed by this kickoff. Baseline product tests executed: 0. See governance/TOOLCHAIN_BASELINE.json for observed local tools; installed tools do not establish approved worker permission or a working database.

Before a first implementation run, admit one exact task and branch; freeze/reconcile starting Git status; restrict writes and network; create disposable synthetic fixtures; define commands/evidence/reviewer and deadline; obtain the required approval. After independent acceptance, integrate through reviewed change and read back authoritative PM state.

F0 exit criterion: Every mapped feature has signed SPEC + accepted DATA/PERM/CORE/API and applicable WEB/MOB/INT/E2E/OPS; no P0 unresolved issue; evidence and scope approved for F0. No foundation milestone is complete merely because these documents exist.
