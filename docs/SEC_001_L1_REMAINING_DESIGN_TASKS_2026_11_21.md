# SEC-001 remaining L1 design tasks

Current E5 source-support status is updated in the 23 November supplement below; earlier unavailable-field tables remain dated history. Owner E1–E4 option selections are recorded separately and are not reopened.

21 November 2026. Planning only. Actual author: Security lead Codex chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a. Existing work order 9dcfd5c7-42a4-4440-8d9a-9a6d49712128 read at v27. Original SEC-001-SPEC FAILED v8; DATA/PERM PROPOSED v1. This packet does not create new PM tasks, change the source DAG or acceptance, or reopen completed artifact reviews.

## Evidence reused

Exact local hashes matched on 21 November:

| Existing artifact | SHA256 | Use |
|---|---|---|
| SEC_001_L1_DATA_PERMISSION_DESIGN.md | 6ad2b853dc6683c3fb72b72ea24d71d690dd9900b81eebc3f3909f0381685485 | Frozen qualified-pass model and actor policy proposal |
| SEC_001_ACCEPTANCE_VERIFICATION_SPEC.md | 8a66177d91bcc866aa5446f8eb6531887314ee2120e0ff4256bccb7ea538ea57 | Qualified design-only pass, SEC-VERIFY-001/002 closed; future evidence requirements |
| SEC_001_TRANSACTION_PRECONDITIONS_v1.md | cbd833789be9eb1c5fc86f665ad51d21f2a567799e9eafc91a31824ff027f101 | Supervisor-relayed independent qualified source/design pass; lock/precondition proposal |

Completed review attribution remains /root/execution_review as recorded in the existing work order. No new review of this packet is claimed. Historical awaiting-review language inside frozen documents remains unchanged; current dispositions are recorded separately. Prosper/Jabulani/Lufuno are assigned roles, not credited contributions.

## Current partial-design boundary

Proposed initial functional surface: active organizations and active branches, list/detail, organization-scoped branch creation, versioned name-only update. Effective permissions come from authoritative selected-org membership and operation-bearing grants; role labels alone confer no rights. Existing A/B examples and future transaction/rollback/replay oracles are reused. No new SQL, schema migration, endpoint, identity adapter or permission grant is authored here.

No implicit organization creation, ownership change, platform support bypass, grant administration, branch state transitions, historical reads, rename, deletion or code reuse. These are explicitly unresolved/excluded, not completed feature coverage. Retaining existing design material does not approve the business policies below.

## Small tasks and exact acceptance

Local planning IDs below are work-order checklist items, not imported task IDs or runnable worker jobs. Every design acceptance is distinct from original task acceptance.

| Local item | Accountable ownership | Exact output and acceptance | Current result / next step |
|---|---|---|---|
| L1-REM-01: remaining scope and provenance | Lead author; supervisor records scope disposition | One pinned list of included/excluded operations, source IDs and existing reviews; no alteration to frozen artifacts, original acceptance or DAG | This packet provides the list and pins. Supervisor scope disposition pending; no repeated artifact review requested |
| L1-REM-02: actor-operation boundary checklist | Lead drafts; actual distinct reviewer must be named by supervisor if new material needs review | Every row below specifies effective org/branch scope and allow/deny/blocked oracle; no role-only or cross-org authority; owner-dependent operations explicitly BLOCKED_POLICY | Checklist below prepared. These are planned oracles, all NOT_EXECUTED; no fresh reviewer assigned to this packet |
| L1-REM-03: E1–E4 policy dispositions | Human product owner decides; supervisor records attributable answer; lead maps its consequences | Each decision records selected option or explicit deferral, actor/approval boundary, excluded operations, effective date and rationale; no unanswered choice represented as approval | Decision fields below remain PENDING_OWNER. Defaults are recommendations only |
| L1-REM-04: E5 identity interface | Supervisor coordinates supported identity-service contract; lead maps it without calling a provider | Source/version identifies issuer, subject mapping, verified claims, revocation/outage contract; list exact missing fields and effect on permission evaluation; synthetic identity cannot count as provider acceptance | Interface acceptance checklist below prepared; external source and supported values absent, BLOCKED_EXTERNAL |
| L1-REM-05: source-task traceability and sequencing disposition | Lead prepares crosswalk; supervisor owns governance decision and enforcement; future independent reviewer verifies actual evidence | DATA/PERM/CORE/API/WEB/E2E/OPS each retain original criterion and evidence class; any proposed sequencing mechanism is separately attributable and independently checked before eligibility changes | Existing verification spec supplies crosswalk including OPS; no new exception. SPEC remains FAILED. Next concrete step: supervisor obtains E1–E4 answers or records explicit narrow exclusions, and supplies E5 contract source |

## Actor-operation checklist for L1-REM-02

The allow rows are conditional design expectations, not live authorization. Each references the existing reviewed model/spec, rather than replacing them.

| Case | Effective input / operation | Expected design oracle | Existing evidence anchor |
|---|---|---|---|
| AO-01 | A membership active; org-scoped branches.create; create code/name in A | Allow only in A; version 1, one atomic mutation/audit/outbox/receipt; server owns IDs/actor/scope | PERM-P1, DATA-P1, spec C1/C6 |
| AO-02 | Active A membership; read grant only for A1; list/detail | Intersect with A1 before paging/counts; A2 and B1 absent, equivalent safe not-found for forbidden detail | PERM-P2/A1 |
| AO-03 | Active A membership; update grant only A1; name update at current version | Allow A1 only; one version increment, no code/scope modification; stale token no effects | PERM-P3, DATA-A3, spec C2 |
| AO-04 | Branch-scoped create intent or unknown operation/role | Deny; creation requires org scope, no label-derived authority | Frozen actor matrix; verification actor/operation section |
| AO-05 | Multi-org member with separate A/B grants | Resolve selected org first; grants cannot cross org or widen operation scope | Frozen multi-org rule; verification actor/operation section |
| AO-06 | Revoked/unknown membership, stale cache or unavailable authorization store | Deny or safe authorization-unavailable response; no stored replay disclosure or protected mutation | PERM-A2/A4, spec C3/C4/C6 |
| AO-07 | Platform-only actor requests A data or supplies owner/grants | Deny without explicit approved local scope; supplied actor/grants confer no authority | PERM-A3; E2 unresolved |
| AO-08 | Bootstrap, delegation/regrant, lifecycle/history/delete/rename | BLOCKED_POLICY under E1/E3/E4; no endpoint or mock outcome counts as approved policy | Model exclusions; verification unresolved decisions |

Future acceptance must observe scoped responses plus authoritative DB effects, safe errors, rollback, ordered revoke/write races and current-authorized replay. All runtime cases remain NOT_EXECUTED; no plan row is a passed test. A source-only evaluator's review does not prove these application/database behaviors.

## Owner decision worksheet

| Choice | Options already proposed | Recommended narrow first-slice disposition | Required attributable answer fields / status |
|---|---|---|---|
| E1 provisioning | Verified operator-assisted onboarding; verified self-service with approval; open registration | Operator-assisted initial release; current design fixtures do not authorize real bootstrap | Who verifies organization and first owner; approval evidence; duplicate/fraud refusal and recovery authority; selected option or deferral, owner/date. PENDING_OWNER |
| E2 platform support | No bypass; customer-approved time-limited local support grant; permanent global bypass | No bypass; defer support workflow | Who may approve access, scope/expiry/revocation/audit if exceptions chosen; otherwise explicit no-support exclusion. PENDING_OWNER |
| E3 ownership/grants | Restricted owner administration with last-owner protection; delegation; defer administration | Defer admin surface in first slice | Transfer/delegation/revoke/regrant authority, last-owner continuity, scope restrictions and recovery approval; explicit deferral boundary if chosen. PENDING_OWNER |
| E4 lifecycle/retention/code | Active-only no delete/rename; approved lifecycle/history; alias/reservation scheme | Active-only, immutable reserved codes; defer state/history/delete surfaces | Retention duration and purge authority remain undecided; name who approves inactivation/reactivation/history and code reuse or explicit exclusion. No invented retention period. PENDING_OWNER |

An owner may explicitly defer excluded operations for the partial slice; this does not accept original full SEC-001 scope. Record decision ID, actual decision-maker identity, date, exact text and source reference, then map changes to the reviewed contract. Only a changed design delta needs review; do not rerun already completed unchanged reviews.

## E5 external contract input

Required supported contract fields: issuer/environment and immutable source version; audience and signature/key-rotation validation; subject-to-local-user mapping and collision handling; claim meanings and authoritative source; selected-org binding; token expiry/session invalidation; revocation propagation/SLA and authoritative outage behavior. Local membership/grant authority must stay separate from identity claims. Unknown issuer/mapping or unavailable effective authorization fails closed. No secrets or provider requests are needed for this L1 worksheet; supervisor supplies the supported documented contract or records specific unavailable fields. No exact endpoint, SLA or provider availability is assumed.

## Preserved history and next permitted step

Original job db332bd1-f3e6-43f3-b9b0-9c7c449755eb and receipts de2cb566b6bceb1a9f1bc15a715ebf90e237ecbb5d87740e60ec8a43e2088abf, 5cf1cce9363eedadf96a06eff3885a7bc5872df25151ca0756752f1698fc3c5d and 60ade7672d9d28d147d0530bc7b235321083f623c05c522d5bcac5620bed18ad remain untouched. No reset, retry, reroute or adoption of DESIGN_READY follows from this packet.

Concrete next L1 action: supervisor resolves the owner worksheet or records explicit partial-slice exclusions, and obtains the E5 supported contract. Lead then records the decision-to-design delta and exact remaining blocked cases. Runtime/company-scope acceptance still requires separately admitted implementation/environment and distinct evidence review.

The earlier v3 foundation proposal expired 19 November 2026 at 23:59:59 SAST and was not an approval; it is not a current source-edit grant on 21 November. Dependency acquisition, policy activation, source edits, launch, DNS/hosting and deployment remain outside this work. Product runtime HOLD. security.ieosuia.com remains an unconfigured future target per supervisor status, not a release claim.

## E5 explicit unavailable-field disposition — 21 November 2026

Supervisor chat 01a1e546-71f7-7681-bf11-c8196bedabff inspected the scoped architecture contract and directed recording the supported-contract fields as unavailable. Lead also checked this repository's docs/source/ARCHITECTURE_AND_DATA_CONTRACTS.md, SHA256 427bfd73c8d60a5653073f5c09aff3c25337f064a775a46ee4ba7e8da03ef572: its Auth row names IEOSUIA OIDC and local company/site roles after verified claims. It supplies none of the concrete identity-contract fields below. Generic engineering requirements for revocation/outage testing do not establish an identity provider contract.

| Required E5 fact | Observed supported value | Status / design effect |
|---|---|---|
| Contract source version, issuer and environment | UNAVAILABLE | BLOCKED_EXTERNAL; provider and issuer validation cannot be bound |
| Audience and signature/key discovery/rotation contract | UNAVAILABLE | BLOCKED_EXTERNAL; no accepted audience, algorithms, key endpoint or rotation behavior inferred |
| Subject-to-local-user mapping and collision handling | UNAVAILABLE | BLOCKED_EXTERNAL; subject alone cannot establish local membership |
| Authoritative claims and their meanings | UNAVAILABLE | BLOCKED_EXTERNAL; role/owner claims cannot establish local operation rights |
| Selected-organization binding | UNAVAILABLE | BLOCKED_EXTERNAL; client-selected org or cross-org grant union cannot authorize access |
| Token/session expiry and invalidation | UNAVAILABLE | BLOCKED_EXTERNAL; no supported lifetime/invalidation rule assumed |
| Revocation propagation/SLA | UNAVAILABLE | BLOCKED_EXTERNAL; no numeric latency or instant revocation guarantee invented |
| Identity/authorization outage behavior | UNAVAILABLE | BLOCKED_EXTERNAL; proposed local fail-closed behavior is retained, not claimed as provider-supported behavior |

The field-by-field missing-facts alternative requested by the supervisor is now documented. L1-REM-04 missing-fact inventory is prepared; external contract readiness remains BLOCKED_EXTERNAL, not accepted. No external provider, another project, database or credential source was searched. No issuer, key endpoint, claim, SLA or retention value was invented.

The subsequent owner decision remains separately pinned in SEC_001_OWNER_SCOPE_DECISION_DELTA_2026_11_21.md, SHA256 f89817665adb86d492894f3e25c1519b8e79fdc7205125d747df078a2ba12460: E1 operator-assisted approach, E2 no support bypass/workflow, E3 administration deferred, E4 active-only exclusions. Those selections supersede the earlier worksheet's pending option selections only. E1 verifier/evidence/fraud-recovery specifics, E3 future authority and E4 retention/purge remain unresolved. That decision artifact and frozen reviewed documents are unchanged.

Smallest genuinely actionable next step: supervisor routes this exact eight-row missing-field list to the designated identity-contract authority and supplies an attributable supported document/version or explicit unresolved response. This chat is not authorized to message that authority directly. When documentation arrives, lead maps only its supported/unknown fields to the existing local authorization proposal; no provider execution or repeated unchanged review is needed for that mapping. Supervisor may separately obtain E1's verifier/evidence/fraud-recovery specifics while E5 is blocked. There is no remaining E5 value the lead can establish from the scoped repository alone.

Original SPEC FAILED v8, DATA/PERM PROPOSED v1, failed receipts and source DAG remain unchanged. No dependency exception, runtime, activation, launch or deployment follows. Product runtime HOLD.

## E5 checklist reconciliation — 23 November 2026

Accountable external workstream identified by owner: **Ast IEOSUIA Auth**. Supervisor supplied the source-attributed handoff from existing **IEOSUIA Auth** chat 01a06a2e-fc73-7cc2-b796-dc3c46c2644c. Exact paths/hashes, provenance limits and all eight field dispositions are in the existing SEC_001_E5_AUTH_SOURCE_HANDOFF_MAPPING_2026_11_21.md, section Source-contract supplement — 23 November 2026. These are source-report observations, not Security-verified provider/runtime behavior.

L1-REM-04 is now **PARTIAL_SOURCE_DOCUMENTATION**, not eight entirely unknown fields and not completed integration:

| Checklist field | Now supported by source handoff | Remaining status |
|---|---|---|
| E5-1 | Pinned source identities and configured canonical production issuer | Security nonproduction issuer/environment/deployed-source binding unavailable |
| E5-2 | Exact-client aud, RS256/typ/kid/RSA JWKS, code+PKCE S256, callback allowlist/state/optional nonce, single-use five-minute codes | Security client/audience/callback/logout registration absent; rotation/overlap/cache/emergency behavior unassigned |
| E5-3 | Central UUID sub, (iss, account_type, sub), unique links, collision refusal, no automatic merge/relink | Security local mapping/operator procedure and runtime evidence absent |
| E5-4 | Profile versus entitlement/revocation claims distinguished | Company/branch permissions remain local, not implied by claims |
| E5-5 | No generic org/membership/role claim; Auth explicitly delegates local org binding to Security | Local design/implementation responsibility; no fabricated provider claim |
| E5-6 | Codes five minutes; access/ID 300s; customer inactivity 30min; admin default5min | Security refresh/environment contract unavailable |
| E5-7 | Reusable-credential revocation and current userinfo checks; existing JWT may survive remaining five-minute lifetime | Formal disable/revocation SLA/back-channel events unavailable; no instantaneous-revocation acceptance |
| E5-8 | Security fail-closed rule for auth/JWKS/userinfo outage retained | Provider availability/offline grace/fail-open contract unavailable; no measured/implemented acceptance |

Next smallest L1 task: supervisor obtains the supported Security-specific nonproduction client/environment disposition and explicit unsupported operational fields from the accountable Auth authority; lead maps only changed details into the existing local identity/org-selection design. A request for documentation does not authorize registration, credentials or provider access. No new task decomposition or repeated unchanged review is needed.

E1–E4 owner choices and their unresolved operational details remain as recorded in the owner-decision delta. SPEC FAILED v8, DATA/PERM PROPOSED v1 were verified through scoped PM on this turn; no statuses, dependency edges, original criteria, old jobs/receipts or execution grants changed. No product/runtime/deployment acceptance is established. Only this existing checklist and the existing E5 mapping note were updated.
