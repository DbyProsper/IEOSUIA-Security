# Organization and branch data and permission design

2026-11-17. Status: PROPOSED L1 refinement for work order `9dcfd5c7-42a4-4440-8d9a-9a6d49712128`; not execution or acceptance of SEC-001-DATA/PERM. Actual author: Security lead Codex chat `01a1e917-3e17-79a3-bee4-3cf78d949a5a`; revision 1 independent reviewer: /root/execution_review, NEEDS_CORRECTION_DESIGN_ONLY; revision 2 awaits rereview. Assigned humans are not contributors.

Scope: SECURITY_OS / PM project `8cf0a2c0-02e2-59b7-ae30-00857be3b495`. Package hash `974c827d10917c9299a77e2d959f26ed245ecc18617aff37595120fcf6ba3e1c`, import revision `aab45c59797305079d2b0b60ab76ddc331b3f97d7f2b55016a716e4e44735eb7`. Original source plan SHA256 `357c7b788b3172fabffc34850f8daafc41ffdf322c72db2333f728c845f593d0`. Original criteria and DAG remain unchanged.

Original shared acceptance: “An org can create branches; every list and mutation is bounded by resolved org and branch scope”. DATA still requires fresh MariaDB migrate/seed/rollback rehearsal with tenant-key/integrity assertions and verified behavior/company scope plus signed review; PERM still requires automated actor/operation allow/deny and foreign-org/revoked-actor cases plus verified behavior/company scope and signed review. Nothing below satisfies those runtime requirements.

Supervisor decision: DESIGN_READY requires specific changes before adoption; runtime dependency exception rejected under HOLD; design-only exception unapproved/unenforced. This document is independently authorized L1 refinement, not that exception. Failed job `db332bd1-f3e6-43f3-b9b0-9c7c449755eb` and all receipts remain intact; separate artifact PASS does not accept original SPEC. No new worker invocation, install, SQL execution or service is authorized.

## Excluded policy decisions

E1: Organization bootstrap authority, verification, legal identifiers and initial owner provisioning are unresolved. No public self-registration or owner-grant endpoint is designed as enabled.

E2: Platform-admin cross-company/support access is unresolved; deny by default. No break-glass role or implicit global bypass.

E3: Owner transfer, last-owner removal, company-admin delegation and grant management policy require approval. No production role assignment is implied; examples use fictional pre-established grants only.

E4: Retention, legal deletion, deactivation/reactivation prerequisites and effects on future workforce/site modules require policy review. Hard delete, branch transfer and branch-code reuse are excluded. Active/inactive below are proposed states, not approved product policy.

E5: Real OIDC issuer/subject validation, revocation SLA and provider outage contract await PLAT-001. Synthetic identity scenarios are design fixtures only.

## MariaDB schema candidate

Use InnoDB in a single NestJS modular monolith; no separate backend or PostgreSQL. Proposed internal IDs are BIGINT UNSIGNED allocated server-side, represented as decimal strings in JSON. UTC DATETIME(6) timestamps, explicit state strings with allowlist CHECK constraints, positive BIGINT UNSIGNED versions. MariaDB version/collation/constraint behavior must be pinned and verified before DDL adoption. No executable migration is included.

| Table | Proposed columns and keys | Scope and integrity |
|---|---|---|
| organizations | id PK; display_name VARCHAR(160); state VARCHAR(16); version; authz_epoch; created_at/updated_at | Root scope; state ACTIVE/INACTIVE; version >=1; authz_epoch >=1. Legal identifiers/bootstrap omitted pending E1 |
| branches | organization_id; id; code VARCHAR(32); name VARCHAR(160); state; version; created_at/updated_at | PK(organization_id,id); FK organization_id -> organizations.id RESTRICT; UNIQUE(organization_id,code); organization_id and code immutable after creation |
| memberships | organization_id; id; user_id; state; authz_version; created_at/revoked_at | PK(organization_id,id); UNIQUE(organization_id,user_id); FK org; user FK to local users once SEC-002 contract reviewed; no anonymous membership |
| role_grants | organization_id; id; membership_id; role_key; scope_kind; branch_id nullable; version BIGINT UNSIGNED CHECK(version >= 1); revoked_at | PK(org,id); composite FK(org,membership_id) -> memberships; composite FK(org,branch_id) -> branches; ORG requires branch_id NULL, BRANCH requires non-null |
| audit_log | organization_id; id; actor_user_id; action; resource_type/id; request_id; occurred_at; before/after safe fields | Composite scope key; no cascading delete; attributable successful changes in same transaction; retention/purge policy unresolved |
| outbox | organization_id; id; event_type; aggregate_type/id/version; payload; created_at; delivery_state | UNIQUE(org,event_type,aggregate_type,aggregate_id,aggregate_version) where one event per transition; committed with mutation; no provider delivery in this slice |
| command_receipts | organization_id; actor_user_id; operation; key_digest; fingerprint; outcome; resource_id; created_at | UNIQUE(org,actor,operation,key_digest); proposed administrative replay contract, retention unresolved; no secrets/raw credentials |

Normalize branch code as trimmed uppercase ASCII `[A-Z0-9_-]{1,32}` using a binary ASCII collation for equality. Name is Unicode display text, trimmed, 1..160 characters; names are not identifiers and need not be unique. Code is immutable after creation: no rename, hard delete, transfer or alias release is supported. Code uniqueness includes inactive rows; inactivation retains the row and code, so no silent reuse is possible. This narrow immutability choice is proposed policy, not owner approval. IDs, organization_id, version, actor, grants and timestamps are not client-writable fields. Membership/grant table details are proposed cross-feature interfaces to SEC-002/003, not final schemas for those features.

Nullable grant scope complicates uniqueness: propose separate scope discriminator plus explicit normalized target key, with a unique key over (org,membership,role,scope_kind,target_key); enforce target_key=0 for ORG, target_key=branch_id for BRANCH. Branch IDs must be positive. Do not assume a UNIQUE key containing NULL prevents duplicate org grants. Validate this design against the chosen MariaDB release before implementation; revocation updates the existing logical grant instead of creating an ambiguous duplicate. Regrant history belongs in append-only audit.

Proposed indexes: branches(org,state,id) for allowed ordered lists; memberships(org,user_id,state) for actor resolution; grants(org,membership_id,revoked_at,scope_kind,branch_id) for effective scope; audit(org,occurred_at,id); outbox(delivery_state,created_at,id) for a privileged scope-aware worker. Global worker indexes do not grant global data access. Query plans and index redundancy require later MariaDB evidence.

## Transactions and lifecycle

All write paths first resolve the verified local user and selected org; in a MariaDB transaction lock the relevant org/membership/grant records in a stable order, recheck active state/effective permission, then mutate with expected version, append safe audit/outbox and commit. Revocation follows the same lock ordering, so a command committed before revocation may remain valid; one serialized after revocation must fail. Already returned data cannot be recalled. Do not claim stronger instantaneous distributed revocation without an approved provider contract.

| Proposed transition | Preconditions | Atomic effects / refusal |
|---|---|---|
| Branch absent -> ACTIVE | Existing active org, explicit org-scoped branches.create grant, valid code/name | Insert branch v1; uniqueness/FK constraints; audit/outbox; return 201 |
| ACTIVE -> ACTIVE edit | Explicit update grant and visible branch, If-Match version | Update only name by version; reject supplied code fields; increment version; conflict changes nothing |
| ACTIVE -> INACTIVE | Explicit deactivate grant, approved policy/prerequisites under E4 | Versioned state change plus audit; block new business writes; retain history |
| INACTIVE -> ACTIVE | E4 resolved, explicit reactivate permission and current version | Revalidate org/prerequisites; no implicit resurrection of revoked grants |
| Organization ACTIVE -> INACTIVE | Separate E4-approved authority, not this slice | Increment org authz_epoch; stop scoped business writes; no physical cascade |
| Membership ACTIVE -> REVOKED | E3-approved grant-admin policy, distinct operation | Increment authz_version/org epoch as applicable; preserve grants/audit; next serialized access denied |
| Grant effective -> REVOKED | E3-approved scope; expected role_grants.version matches current | Mark revoked; atomically increment grant version, membership.authz_version and org.authz_epoch with audit/outbox; stale version has no effects; invalidate permission cache |

Organization/membership/grant administrative transitions are contract boundaries, excluded from executable endpoints until their policies are resolved. Branch state does not replace actor permission. Ordinary inactive-branch reads are denied unless explicit historical-read permission is approved. Permissions are rechecked before every page, mutation, file/export link, websocket subscription and background operation; cached lists never authorize requests. Cache failure must not allow access; privileged writes use authoritative state. Revocation events accelerate invalidation but do not replace database checks.

## Actor-by-operation matrix

Every cell is a proposed functional policy conditional on an explicit, currently effective local permission and permitted scope, not a live role grant. Permission union never widens beyond each grant's attached scope. Unknown roles/operations default deny.

| Actor category | Own org summary | Visible branch list/detail | Create branch | Edit branch | State change | Manage owners/grants |
|---|---|---|---|---|---|---|
| company_owner with explicit org grant | Allow minimal summary | All permitted org branches | Allow with branches.create | Allow with branches.update | Excluded E4 | Excluded E3 |
| company_admin | Only explicit read grant | Explicit grant scope | Excluded E3 delegation | Explicit update grant scope only, if delegation approved | Excluded | Excluded |
| branch-scoped actor | Minimal summary if separately allowed | Assigned branch set only | Deny; creation requires org scope | Only explicit scoped update grant | Deny pending E4 | Deny |
| platform_admin without local company grant | Deny E2 | Deny E2 | Deny | Deny | Deny | Deny |
| other role / client / guard | No implicit rights | Explicit approved read permission only | Deny | Deny | Deny | Deny |
| revoked/unknown user or inactive membership | Deny | Deny | Deny | Deny | Deny | Deny |

For user membership in both A/B, selected org is server-resolved from verified membership and route/context; do not union permissions across companies. A company-owner label for A does not grant branch access in B. OIDC subject alone establishes neither ownership nor local role. Requests cannot supply a replacement actor or effective branch set.

## Scoped REST and errors (proposed)

Prefix `/api/v1/security`. Selected-org context is validated on every call. Organizations GET returns only authorized minimal org summaries; GET organizations/{id} is scoped. Organization POST/owner mutation stay excluded under E1/E3. Branch list/detail/create/PATCH are imported candidates needing reviewed schemas. PATCH allows only name; reject code fields with 400 INVALID_REQUEST after authorization; status transitions are separate proposed commands after E4 resolution, not a backdoor PATCH field.

| Request | Proposed contract |
|---|---|
| GET /branches?state=ACTIVE&after=...&limit=... | Allowed state filter, limit 1..100, stable id ordering; bind opaque cursor to org/filter/scope, recheck current rights; counts only within visible scope |
| GET /branches/{id} | Query (resolved org,id) intersect allowed branch set; reject unscoped lookup |
| POST /branches | Body code/name only; explicit org-create permission; Idempotency-Key proposed required for safe creation replay; key binds actor/org/operation/fingerprint; identical authorized replay returns original result, mismatch 409 |
| PATCH /branches/{id} | Require If-Match current opaque version; body name only; code field rejected; current effective rights and transaction preconditions checked before write |

Success includes data and meta.request_id/version. Safe error envelope includes error.code/message and request_id; never private identifiers, foreign existence or SQL/provider details. Authentication failure 401 AUTHENTICATION_REQUIRED; valid identity but missing operation rights 403 PERMISSION_DENIED; missing or foreign/out-of-branch object 404 RESOURCE_NOT_FOUND with same safe shape; stale version 409 VERSION_CONFLICT; scoped duplicate code 409 BRANCH_CODE_CONFLICT after auth checks; mismatched replay 409 IDEMPOTENCY_CONFLICT; invalid fields/filter/cursor 400 INVALID_REQUEST; missing If-Match 428 PRECONDITION_REQUIRED; inactive-state business conflict 409 RESOURCE_INACTIVE only for visible authorized resources; unavailable effective authorization 503 AUTHORIZATION_UNAVAILABLE; unexpected failure 500 INTERNAL_ERROR with no partial commit. Exact error convention requires API review; no endpoint exists by this design.

Replayed writes must reauthenticate and reauthorize before disclosing stored outcomes. Request fingerprint includes normalized fields and expected version; key reservation/result/mutation share one transaction or an explicitly reconciled durable protocol. Rollback leaves no success receipt. This is an administrative replay proposal, not an assertion of implemented exactly-once semantics.

## DATA design examples — all NOT_EXECUTED

| ID | Fictional setup/action | Expected future runtime evidence |
|---|---|---|
| DATA-P1 | A creates HQ and B creates HQ | Both succeed; UNIQUE scoped by org; DB rows/audit/outbox agree with responses |
| DATA-P2 | A edits A1 at v1 | Row v2, expected fields only, one audit/outbox transition, B untouched |
| DATA-P3 | Approved A deactivation after E4 resolution | A1 INACTIVE retains code/history/FKs; new business writes blocked |
| DATA-A1 | Concurrent A creates codes hq and HQ | Normalized duplicate; one committed branch; loser safe conflict, no orphan audit/outbox |
| DATA-A2 | Insert A-scoped grant referencing B1 | Composite scope FK refusal; transaction rollback; no cross-company reference |
| DATA-A3 | Two edits from v1; second loses version race | One v2 result; stale update refused, no lost edit, no false success receipt |

Later migrate/seed/rollback rehearsal must also prove rollback after injected audit/outbox failure, code reuse refusal, invalid grant target/check refusal and Unicode/length boundaries in real disposable MariaDB. No SQLite substitute constitutes acceptance.

## PERM design examples — all NOT_EXECUTED

| ID | Fictional setup/action | Expected future runtime evidence |
|---|---|---|
| PERM-P1 | Active A owner with explicit org create grant creates A2 | Allow; resolved actor/org recorded; no B mutation |
| PERM-P2 | A actor with A1-only read lists branches | Only A1, scoped counts/cursor; no A2/B1 metadata |
| PERM-P3 | A actor with A1 update permission edits A1 v1 | Allow within explicit scope; API/DB/audit agree |
| PERM-A1 | A actor substitutes B1, then unassigned A2 | Same safe not-found shape; no data or changes; no foreign existence signal |
| PERM-A2 | A actor's membership revoked, reuses session/cursor/replay key | Deny on next serialized check, no stored outcome disclosure or mutation |
| PERM-A3 | platform_admin with no local grant supplies company_owner/org in body | Deny; no role escalation; immutable fields rejected; no org bypass |

Later tests also cover unavailable authorization store, concurrent revoke/write ordering, multi-org membership switching, forged cursors and stale cached websocket/job permissions. A role assignment in a plan is never a passing fixture or reviewer receipt.

## Revision 2 grant concurrency interface and correction cases

Grant administration remains excluded by E3. This specifies its proposed interface only: create a grant at version 1; every effective mutation (including revoke and any later approved regrant) compares the expected role_grants.version and increments it exactly once without resetting. Revoke/regrant also increments membership.authz_version and organization.authz_epoch in the same transaction and existing stable lock order, with audit/outbox. A stale token returns 409 VERSION_CONFLICT with no row, authorization-token, audit or outbox changes. Already-revoked at a current token is a no-op, not a second successful transition. Identical authorized idempotent replay returns the original outcome after current authorization. No grant endpoint or policy is enabled here.

Additional planned adversarial cases, all NOT_EXECUTED:

| ID | Fictional action | Expected future evidence |
|---|---|---|
| DATA-A4 | Create A/HQ; attempt rename to WEST, then create another A/HQ; repeat after inactivation | Rename rejects without effects; duplicate HQ conflicts before/after inactivation; B/HQ independently allowed |
| DATA-A5 | Two E3-authorized synthetic grant-admin commands use expected v4 | At most one new transition to v5; stale loser changes no grant/authz/audit/outbox; later approved regrant with current token increments to v6 |
| PERM-A4 | Revoke at v4 commits; stale regrant v4 and branch write using cached permission follow | Regrant conflicts without effects; next serialized branch command denies; stale cache cannot restore rights |

Correction lineage: exact revision 1 retained in `reviews/SEC_001_L1_DATA_PERMISSION_DESIGN.r1.md`, SHA256 `042f204a3c85efef529f31a63e145774379dec7d94f7ca7a5c15bf89bb949a39`; findings retained in `reviews/SEC_001_L1_DATA_PERMISSION_DESIGN.r1.review.json`. SEC-L1-REV-001 addressed by proposed immutable code/name-only edits and DATA-A4; SEC-L1-REV-002 addressed by explicit grant version and DATA-A5/PERM-A4. Independent verification remains pending. Original source plan, failed worker receipts, E1..E5 exclusions and runtime HOLD remain unchanged.

## Handoff after correction

Technical draft is ready for L1 independent design review, not DESIGN_READY. Next action: resolve E1..E5 decisions with the supervisor and review the exact schema/policy/error proposals; revise documentation with disposition. Supervisor owns checkpoint/eligibility enforcement. Do not change original DATA/PERM task states, original acceptance/DAG or exhausted jobs. No product runtime, dependency installation, provider call, customer data, migration, deployment or new model worker attempt was performed.
