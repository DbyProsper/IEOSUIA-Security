# IEOSUIA Security audit — 21 November 2026

Prepared by Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a. Scope: this repository and PM project 8cf0a2c0-02e2-59b7-ae30-00857be3b495 only. Evidence: live supported scoped state, portfolio-state and execution-state; Git inventory; reviewed artifact hashes and source inspection. This is a progress/evidence audit, not fresh independent source acceptance or a penetration test. No product code, compiler, tests, database, provider or deployment was executed.

## Overall result

Planning, governance, owner scope decisions, reviewed SEC-001 design and a small source-only authorization evaluator exist. A buildable/running Security application does not yet exist in the inspected checkout. No original product task or feature is accepted. There is useful progress, but no defensible overall implementation-completion percentage beyond the formal accepted-task/feature counts.

| Authoritative PM measure | Current result |
|---|---|
| Milestones | 6, all PROPOSED |
| Features | 50, all PROPOSED; 0 accepted |
| Tasks | 439: 438 PROPOSED, SEC-001-SPEC FAILED v8; 0 completed |
| Dependency edges | 611 |
| Candidate APIs | 312 planning candidates, not implemented endpoints |
| Shared admissions | 8 planning/admission records; not proof of integrated providers |
| Task types | SPEC/DATA/PERM/CORE/API/E2E/OPS: 50 each; WEB:48; MOB:31; INT:10 |
| Work order before audit update | 9dcfd5c7-42a4-4440-8d9a-9a6d49712128, OPEN v30 |

## Completed or prepared work, with limits

| Area | Verified evidence / outcome | Limit |
|---|---|---|
| Project setup | Dedicated repository, scoped PM connection, imported source IDs/criteria, feature/task inventory, architecture and governance docs | Setup is not delivered product functionality |
| Architecture | NestJS/TypeScript/Node modular monolith; MariaDB; React/TypeScript/Vite web; Flutter mobile; tenant-scoped authorization and evidence rules | No runnable framework foundation or database implementation |
| SEC-001 design | Proposed organization/branch/membership/grant/audit/outbox/receipt model, actor matrix, scoped APIs/errors and positive/adversarial cases | Qualified design-only review, not implemented schema or authenticated API |
| Model correction review | Actual reviewer /root/execution_review; QUALIFIED_PASS_DESIGN_ONLY; SEC-L1-REV-001/002 closed; exact local review JSON retained | No runtime or original-task acceptance |
| Verification specification | Initial commit 4aae7f8, correction 7fcbbed; vacant RACE01 race fixture and explicit missing OPS evidence fixed; independent qualified design-only pass relayed and recorded on work order | No planned case has become executed acceptance evidence |
| Transaction design | Organization-first serialization, current authorization checks, stable lock ordering, replay/version/rollback oracles; supervisor-relayed independent qualified source/design pass | No MariaDB transaction or concurrency run |
| Small implementation slice | Four TypeScript contract/evaluator/test files, 25,864 bytes, matching the reviewed corrected overlay; 26 test definitions | Uncommitted, no compiler/typecheck/test execution; no auth/SQL/API enforcement |
| Source corrections | Mutable operation allowlist and masked sparse-array validation findings corrected; final SOURCE_PASS from /root/execution_review relayed and retained on work order | Source-only review does not prove test success or application behavior |
| Dependency research | Pinned upstream tree/package/lock metadata; qualified blob manifest; separate dependency-compatibility note and missing-facts list | Historical lock not adopted; exact dependency/profile evidence remains incomplete |
| Node acquisition preparation | Candidate/checksum metadata and bounded acquisition helper source; helper manifest PREPARED_NOT_INVOKED_ACQUISITION_HOLD | No inspected receipt establishes archive acquisition/extraction or toolchain activation |
| Owner scope | E1 operator-assisted onboarding approach; E2 no support bypass/workflow; E3 administration deferred; E4 active-only exclusions | Narrow design choices only; operational details remain unresolved |
| L1 decomposition | Five small remaining-design checklist items, eight actor-operation oracles, explicit E5 field inventory | Prepared planning items, not new runnable PM jobs or acceptance |
| E5 escalation | Exact missing fields sent to supervisor at the user's direct request | Message acceptance confirms sending; supported identity contract has not been supplied in inspected evidence |

The evaluator accepts already-resolved DTOs, checks actor/org/membership/grant state and scope, requires organization scope for branch creation, and returns explicit permitted scope or denial. It cannot authenticate a user, prove snapshot freshness, query/filter SQL, enforce an endpoint or emit durable audit by itself.

## Preserved failures and review lineage

Original job db332bd1-f3e6-43f3-b9b0-9c7c449755eb remains FAILED v11, retry_count 1, resources_open 0. No live lease or accepted original-task review.

| Receipt | Result and meaning |
|---|---|
| de2cb566b6bceb1a9f1bc15a715ebf90e237ecbb5d87740e60ec8a43e2088abf | Initial implementation artifact PASS; structure/source/case coverage only |
| 5cf1cce9363eedadf96a06eff3885a7bc5872df25151ca0756752f1698fc3c5d | Independent FAIL: artifact sourceCommit mismatch; runtime/company-scope acceptance also outstanding |
| 60ade7672d9d28d147d0530bc7b235321083f623c05c522d5bcac5620bed18ad | One correction FAIL: malformed/duplicated contract examples |
| bf6d7a739eeb125b1955a1fba1d67c500d4e42e012e92adedaee50a6f36a2303 | Separate retained-draft review PASS; case 83b11c3a-c10c-4e3a-97b0-cbc04ebaa00e stays PARTIAL v4, acceptance false |

The later review did not turn the original failure into success. These receipts, original criteria and source DAG remain unchanged.

## Current blockers and audit findings

1. **Buildable foundation absent.** backend/package.json, package-lock.json, tsconfig.json, src/main.ts and src/app.module.ts are absent. Tracked backend/web/mobile content is only .gitkeep; four backend TS files exist as untracked source. There is no inspected web or mobile application implementation, migration, controller or integrated branch service.
2. **No product-runtime evidence.** No compiler/build/test pass, real MariaDB schema/seed/rollback, authenticated API, browser/device flow, provider sandbox, load/restore or release acceptance is established. Test source is NOT_RUN. The audit did not run these because runtime remains held.
3. **E5 contract unavailable.** All eight required categories are BLOCKED_EXTERNAL: source/version/issuer/environment; audience/signature/key rotation; subject mapping; claim authority; org binding; expiry/invalidation; revocation SLA; outage behavior. OIDC naming is insufficient. No alternate project or private provider source was searched.
4. **Owner details remain incomplete.** E1 needs verifier/evidence/fraud-recovery procedure; E3 future grant/ownership authority and last-owner continuity remain deferred; E4 retention/purge/lifecycle/history remain unresolved. Approved exclusions do not satisfy the full original feature.
5. **Dependency/toolchain admission incomplete.** Exact selected @types/node metadata, selected compiler/Node profile and publication/source binding for remaining packages need completion/admission. Historical 12.4 lock copy is forbidden. Previous package-version observations are dated metadata, not a current-latest recommendation. No need to repeat historical research without a concrete missing field.
6. **No valid new foundation/source grant.** v3 was PROPOSED, never approved, and expired 19 November 23:59:59 SAST. The earlier four-file source scope and its correction were consumed. Neither permits more edits, tests or commits now.
7. **Worker availability is impaired.** Current PM scheduler status STALE, schedulerVerified false; last tick 2026-11-19 22:05:04.919 UTC (20 November 00:05:04.919 SAST). Implementation/review connectors remain admitted, but that is not fresh worker health. No active, queued or review-pending job exists.
8. **ACTIVE policy is exhausted for new work.** Original policy f1e2112e-1f55-4409-8254-90365881f246 is PAUSED. Successor 6a53fc69-2b22-449b-9f8d-e646d32f8350 is ACTIVE through 24 November 12:57:54.548 UTC, but its exact grant was one review of the retained draft, already consumed. No new metadata/source/runtime worker dispatch follows from ACTIVE status.
9. **SPEC sequencing remains unresolved.** Original SPEC needs runtime/company-scope evidence, while DATA/PERM depend on SPEC. DESIGN_READY and a dependency mechanism were proposed but are not adopted/enforced. No silent task transition or DAG exception is justified.
10. **Work is not fully preserved in Git.** HEAD remains 7fcbbed1919150fbc91d71a01d651e6b9f629192 on codex/security-branch-policy-source-v1. No tracked diff; reviewed model/refinements/decisions/research and four TS files are untracked. They exist locally and some are hash-bound in PM, but are not reproducible solely from committed HEAD. No unrelated file was staged or committed during this audit.
11. **Some evidence records retain historical wording.** Frozen model/spec/handoff artifacts still say pending review although later dispositions exist in PM. Preserve frozen bytes, but expose a current evidence index to avoid misleading readback. Foundation v2 review identity remains explicitly UNCONFIRMED in the work order; do not infer it from a different source review. Historical receipt hashes in evidence arrays must retain their revision labels.
12. **Delivery absent.** security.ieosuia.com remains an unconfigured future destination according to recorded supervisor status. No built/release-reviewed application, DNS/hosting/TLS admission or deployment receipt establishes readiness. This audit did not probe the public domain.

## Attribution correction retained

Supervisor clarified that the owner's direct approval in supervisor chat covers the four E1–E4 recommended design dispositions only. The supervisor's instruction to obtain E5 is a supervisor coordination next-action, not an extra owner grant. Separately, this chat contains the owner's direct instruction to send the E5 list to the supervisor; that send was performed. Both facts can coexist. Earlier messages remain history; neither attribution permits provider access, credentials, acquisition, source-grant extension, runtime or activation. This correction is recorded here without rewriting prior owner-decision artifacts.

## Remaining product scope

All 50 feature contracts remain unaccepted. Apart from the bounded SEC-001 design/evaluator work, no implemented product behavior was found for these groups:

| Feature IDs | Remaining product work |
|---|---|
| SEC-001–006 | Organization/branches, identity mapping, server permissions, audit/retention, tenant settings, durable jobs/outbox |
| SEC-007–010 | Customers/contacts, service contracts/SLAs, sites/posts, geofences |
| SEC-011–019 | Guard profiles/credentials/devices, staffing, shifts/swaps, GPS attendance/corrections, timesheets |
| SEC-020–025 | Patrol routes/scans/execution/escalation, occurrence book, handover |
| SEC-026–034 | Incidents/evidence/investigations, SOS, alert queue, dispatch, messaging, live event stream, inspections |
| SEC-035–039 | Visitor access, equipment custody, vehicles/trips, leave/availability |
| SEC-040–041 | Client portal/SLA views and operational analytics |
| SEC-042–046 | SMS/push, QR, Invoices/Accounting, payOS subscription and maps adapters |
| SEC-047–050 | Offline conflict resolution, location privacy/retention, SLA automation, security/performance/disaster recovery readiness |

For each applicable feature the remaining chain is business specification, MariaDB data/integrity, permissions, domain logic, APIs, web/mobile/integration surfaces, executed adversarial/end-to-end evidence, operational documentation and distinct original-criteria acceptance. The existing feature inventory lists every individual contract; this grouped view does not reduce the denominator.

## Ordered next steps and ownership

| Order | Action / owner | Completion evidence |
|---|---|---|
| 1 | Supervisor obtains E5 supported contract from designated authority; lead maps it | Attributable source/version, every required field supported or explicitly unknown; no provider call needed for documentation |
| 2 | Product owner supplies remaining E1 details; supervisor records exclusions and future E3/E4 decisions | Named verifier/evidence/recovery procedure; explicit deferred policy boundaries; no invented retention period |
| 3 | Lead completes exact missing dependency facts; supervisor chooses/adopts one compatible profile | Exact registry/source/version/peer/engine/type metadata and approved complete manifest inputs |
| 4 | Supervisor resolves sequencing and prepares a fresh bounded source authorization; PM authority diagnoses stale scheduler separately if workers are needed | Attributable checkpoint/eligibility decision and verified enforcement where applicable; exact paths/base/overlay/limits/expiry/reviewer; no reuse of expired/consumed grants |
| 5 | Authorized implementer authors the seven-file minimal Nest foundation; distinct reviewer reviews exact bytes | Complete private ESM manifest, compiler config, explicit factory/modules/policy adapter and focused test source; frozen evaluator unchanged |
| 6 | Separately admitted engineering scope resolves dependencies and builds/typechecks/tests in an isolated environment | Reproducible lock/tool hashes, real command/exit receipts, retained failures, approved hooks/network/resources |
| 7 | Implement first scoped branch vertical slice with MariaDB and real authorization boundary under separate admission | A/B isolation, active actor rights, scoped paging, create/name-update, concurrency/revocation/replay/rollback and audit/outbox/readback receipts |
| 8 | Build actual web/mobile journeys and sandbox integrations, then independent original acceptance | Authenticated UI/device/API/DB evidence; original task criteria met and attributable reviewer decision; original failure retained |
| 9 | Progress other features in dependency order, CI/operations/privacy/security/load/restore readiness | Per-feature code and runtime evidence, operational owners, R1–R3 acceptance |
| 10 | Owner authorizes exact release before deployment to future target | Version/environment/domain/TLS/rollback/monitoring evidence plus explicit R4 launch decision |

Steps 5 onward are future scope, not authorized by this audit. Steps 1–3 can advance as permitted L1 coordination/research; no working product date or estimate is defensible until scope, dependencies, environment and execution are admitted. Assigned humans have no demonstrated contribution simply from role assignment. Actual recorded authorship is the Security lead; distinct reviews are attributed to /root/execution_review or the recorded artifact worker, with explicit qualifications.

## Evidence location and preservation

Live snapshots: .artifacts/security-audit-state-20261121.json, security-audit-portfolio-state-20261121.json and security-audit-execution-state-20261121.json. Exact untracked inventory: .artifacts/security-audit-dirty-paths-20261121.txt. Key source/design hashes were rechecked and match existing frozen pins. Complete model review JSON remains docs/reviews/SEC_001_L1_DATA_PERMISSION_DESIGN.r2.review.json; other later dispositions are recorded/relayed in the existing work order and are described with that evidence level.

No failed receipt, reviewed snapshot, original source ID/criterion or owner decision was removed. Product runtime, live services and deployment remain HOLD.
