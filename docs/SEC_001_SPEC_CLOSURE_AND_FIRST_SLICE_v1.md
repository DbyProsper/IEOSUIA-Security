# SEC-001 closure decisions and first build slice

18 November 2026. PROPOSED L1 packet, actual author Security lead chat `01a1e917-3e17-79a3-bee4-3cf78d949a5a`; no independent review of this packet claimed. Same work order `9dcfd5c7-42a4-4440-8d9a-9a6d49712128`. Source HEAD at preparation `7fcbbed1919150fbc91d71a01d651e6b9f629192`; plan SHA256 `357c7b788b3172fabffc34850f8daafc41ffdf322c72db2333f728c845f593d0`.

## What the SPEC failure means now

Scoped PM still shows SEC-001-SPEC FAILED v8 with no original acceptance review; SEC-001-DATA/PERM PROPOSED v1. Original failed job `db332bd1-f3e6-43f3-b9b0-9c7c449755eb`, retry 1, and its original receipts remain historical evidence; they must not be reset or rewritten by a later design pass.

The retained initial draft subsequently passed a separately authorized independent artifact review: case `83b11c3a-c10c-4e3a-97b0-cbc04ebaa00e`, receipt `bf6d7a739eeb125b1955a1fba1d67c500d4e42e012e92adedaee50a6f36a2303`. The corrected model, verification specification and transaction refinement received bounded independent design/source dispositions. These establish reviewed design material, not product behavior or original task acceptance.

Original acceptance remains:

> An org can create branches; every list and mutation is bounded by resolved org and branch scope

Original SPEC evidence remains:

> Approved business-rule/state matrix plus 3 positive and 3 adversarial examples; verified actual behavior and company-scope evidence; signed reviewer decision before Accepted

The matrix/examples now exist as proposed reviewed documentation. Owner policy approval, actual behavior/company-scope receipts and signed original-task review are absent. SPEC-to-DATA/PERM source edges remain unchanged, while SPEC's own runtime evidence depends on downstream implementation. That sequencing defect is unresolved: no design pass silently grants dependency eligibility.

## Smallest closure actions, without restarting work already reviewed

| Action | Existing evidence to reuse | Exact remaining disposition |
|---|---|---|
| Freeze a scope-limited business contract | Model SHA256 `6ad2b853dc6683c3fb72b72ea24d71d690dd9900b81eebc3f3909f0381685485`; reviewed permission/state examples | Record owner policy choices below or explicit excluded operations; do not call exclusions full original-feature acceptance |
| Resolve design-to-implementation sequencing | Transaction SHA256 `cbd833789be9eb1c5fc86f665ad51d21f2a567799e9eafc91a31824ff027f101`; separate DESIGN_READY proposal | Supervisor/governance decision on exact design checkpoint/dependency mechanism, followed by independently verified PM/controller enforcement; absent today |
| Admit one source/runtime development scope | Source metadata/manifest and portable Node candidate, all qualified metadata only | Reconcile unknown acquisition dispatch, approve exact source/tool/DB/environment/paths/branch/budget/expiry/reviewer; separate acquisition and runtime authority, neither granted here |
| Prove then review original criteria | Verification spec SHA256 `8a66177d91bcc866aa5446f8eb6531887314ee2120e0ff4256bccb7ea538ea57` | Actual MariaDB/app company-scope/actor/concurrency/rollback receipts; distinct signed review of exact source and original acceptance; preserve original failures |

No additional model worker attempt, credential, dependency install, source adoption or task state transition follows from this packet.

## Routine implementation recommendations

These are proposed reversible technical choices for the eventual bounded slice, not product-policy approvals: NestJS/TypeScript modular monolith and MariaDB as already mandated; server-allocated IDs and immutable ownership keys; normalized scoped unique branch codes; name-only versioned edits; scoped safe errors; deny unknown grants; authoritative permission reads; organization-first serialization and atomic audit/outbox/receipt protocol from the reviewed transaction design. Keep timestamps UTC, synthetic fixtures separate and external adapters disabled. Reuse reviewed test oracles instead of inventing a new acceptance standard.

Code immutability/no reuse is the narrow proposed design baseline; whether business operations require rename or code recycling remains an E4 policy question. No database driver/ORM, Node upgrade, telemetry/deploy dependency or runtime version is selected by these defaults. Those require technical compatibility/source review, not an invented business signoff.

## Genuinely owner-required choices

| Decision | Options | Recommendation and effect on first slice |
|---|---|---|
| E1 first organization/owner provisioning | Verified operator-assisted onboarding; verified self-service with approval; open self-registration | Recommend verified operator-assisted provisioning for initial release, with named authority and evidence requirements. For first development slice use only clearly labeled pre-established synthetic org/membership fixtures; this does not authorize real bootstrap |
| E2 platform support access | No cross-company access; explicit time-limited customer-approved support grants; permanent global bypass | Recommend default no bypass; defer exceptional support workflow. Slice has no support-access endpoint |
| E3 ownership/grant administration | Restricted owner-only administration with last-owner protections; delegated company-admin policy; defer all admin surfaces | Recommend defer administration in first slice, with explicit pre-established synthetic grants only. Before real use decide who approves transfer/revocation/regrant and how last-owner continuity is protected |
| E4 lifecycle/retention/code policy | Active-only initial operation with no delete/rename; approved inactive/reactivate/history rules; historical alias/reservation scheme for rename | Recommend active-only first slice, immutable reserved codes, no hard deletion. Defer state-change/historical-access endpoints. Owner must later choose retention duration/legal deletion and any rename requirement; do not invent retention periods |

E5 issuer/subject, supported claims, revocation and outage behavior is an actual identity-service contract/admission evidence requirement. Recommend fail closed on unknown issuer/local mapping; mocks cannot prove the provider. No identity acquisition or live integration is authorized here. Supervisor owns recorded governance/eligibility decisions; assigned people do not supply signoff merely by assignment.

## First implementation candidate: scoped branch register

Smallest useful vertical slice is **list/create/name-update branches in one selected organization**, with predefined synthetic memberships/grants and positive/foreign/revoked actors. It omits public org registration, support bypass, owner/grant administration, state changes, historical access, external services and web/mobile UI. Those exclusions mean it is a partial SEC-001 build, not full feature acceptance.

No original implementation task is currently eligible. This is the first candidate to admit once sequencing and exact source/runtime capability are independently resolved. The repository currently has no application scaffold or lockfile; the following are proposed paths relative to `C:\IEOSUIA\GitHub\IEOSUIA Security`, not created source or approved write authority:

| Proposed source path | Responsibility |
|---|---|
| backend/src/platform/branches/branches.module.ts | Nest module boundary, no extra service |
| backend/src/platform/branches/branch.contracts.ts | Create/name-update/list intent and safe result schemas |
| backend/src/platform/branches/branch.policy.ts | Actor-operation permission and org/branch intersection |
| backend/src/platform/branches/branch.service.ts | Authoritative preconditions, replay/new intent and transition orchestration |
| backend/src/platform/branches/branch.repository.ts | MariaDB transaction boundary interface; actual driver/adapter reviewed separately |
| backend/src/platform/branches/branches.controller.ts | Scoped REST list/create/name-update, request IDs and safe errors |
| backend/database/migrations/001_organization_branch_foundation.sql | Proposed MariaDB keys/constraints and fixture-compatible authorization foundation; no SQL authored/executed here |
| backend/test/branches/branches.integration.spec.ts | Exact fixture, tenant integrity, replay/race/rollback oracles |
| backend/test/branches/branches.permissions.spec.ts | Actor-operation allow/deny and revocation oracles |
| backend/test/fixtures/security-org-branches.json | Fictional A/B manifests only; no real identities or secrets |

Authorization identity resolution must remain an explicit boundary to SEC-002/003; synthetic fixture wiring is not a production auth implementation. Migrations touching proposed membership/grant contracts require cross-feature design review within this project. Admitted source scaffold, package/lock/tooling paths and actual Git branch must be frozen separately before code changes.

Slice acceptance proposal: A and B can independently own HQ; create under explicit A org-create permission binds only A and returns v1 with one atomic audit/outbox/receipt. A1-only actor lists only A1 with scoped counts/cursor; cannot read/update A2/B1. Authorized name update checks current rights and If-Match, increments once; code/ownership edits refuse. Two vacant RACE01 creators in A yield one winner; B independently succeeds. Lost-response replay returns the same authorized stored outcome without a new mutation; changed fingerprint conflicts and revoked actor cannot disclose outcome. Revocation order, stale grant/version and injected rollback preserve exact invariants under the reviewed transaction specification. Real disposable MariaDB/readback, actual app contract tests and distinct source-bound reviewer receipts are required before any slice acceptance. All these behaviors are currently NOT_EXECUTED.

Smallest next permitted task is independent L1 review of this closure/first-slice scope and attributable policy disposition, not product code or runtime. Future target security.ieosuia.com is destination planning only; no source adoption, deployment configuration, DNS/hosting/TLS authority or launch readiness is claimed.
