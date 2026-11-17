# SEC-001 acceptance evidence and future verification specification

2026-11-17. Revision 2, L1 documentation only, author Security lead Codex chat `01a1e917-3e17-79a3-bee4-3cf78d949a5a`. Initial exact-hash independent L1 review returned NEEDS_CORRECTION_DESIGN_ONLY; this correction awaits rereview and has not been executed. Product runtime HOLD; no SQL, installation, container, model-worker attempt or live provider call is authorized here.

Frozen design target: `SEC_001_L1_DATA_PERMISSION_DESIGN.md`, SHA256 `6ad2b853dc6683c3fb72b72ea24d71d690dd9900b81eebc3f3909f0381685485`, based on HEAD `1612c61d685e359d9233b7ec1c1a7abf0e79a093` as an uncommitted document. Actual independent reviewer `/root/execution_review` issued QUALIFIED_PASS_DESIGN_ONLY, closing SEC-L1-REV-001/002; receipt retained at `reviews/SEC_001_L1_DATA_PERMISSION_DESIGN.r2.review.json`, PM review handoff `ff7fe313-e489-4099-9c47-b6b6069826ad` v2 done. This is design review only. The frozen document's earlier awaiting-rereview wording is historical; its bytes are deliberately unchanged.

Source project SECURITY_OS, PM `8cf0a2c0-02e2-59b7-ae30-00857be3b495`; package SHA256 `974c827d10917c9299a77e2d959f26ed245ecc18617aff37595120fcf6ba3e1c`; import `aab45c59797305079d2b0b60ab76ddc331b3f97d7f2b55016a716e4e44735eb7`; plan SHA256 `357c7b788b3172fabffc34850f8daafc41ffdf322c72db2333f728c845f593d0`. Original FAILED job, three receipts, separate artifact PASS, original DAG and task acceptance remain unchanged. Assigned humans are not credited as implementers/reviewers.

## Original acceptance to evidence matrix

The original common criterion remains: “An org can create branches; every list and mutation is bounded by resolved org and branch scope”.

| Original requirement | Current design coverage | Missing acceptance evidence |
|---|---|---|
| SPEC: approved rule/state matrix, 3 positive/3 adversarial examples | Proposed lifecycle/actor tables, DATA/PERM examples, bounded independent design review | Actual product-policy approval, verified behavior/company scope, signed original-task reviewer decision |
| DATA: fresh MariaDB migrate/seed/rollback, tenant keys/integrity | Composite FKs, unique codes, positive versions, indexes, immutability rules | Real pinned disposable MariaDB schema/seed/up/down/re-up receipts and integrity assertions |
| PERM: automated actor/operation allow/deny, foreign-org/revoked negatives | Explicit actor scopes, default deny, revocation serialization and replay rules | Actual automated matrix against app plus DB readback; real admitted identity boundary where applicable |
| CORE: invariants/rollback/duplicate commands | Transaction and replay protocol proposals | Executed domain/DB concurrency, injected failure and retry results |
| API/WEB/E2E: contracts, responsive/focus and browser/DB journey | Proposed scoped endpoints/errors | Real contract/browser/device/DB evidence and independent decisions for each original task |
| SEC-001-OPS: Readme/API examples, redacted traces, reproducible commands, review links and owner signoff; verified actual behavior/company scope; signed reviewer decision before Accepted | This future verification/receipt specification only; no completed OPS runbook or operational acceptance | Readme and actual API examples, redacted real test traces, independently reproducible commands tied to exact source/environment, review links, attributable owner signoff, verified behavior/company-scope receipts and signed original-task reviewer decision are all absent |

No evidence cell is satisfied by this test plan. Do not equate planned examples, design PASS, mocked identity or artifact-worker PASS with runtime acceptance. SPEC dependency cycle remains a separate governance issue.

## Admission before any future run

Require separately approved exact runtime capability: project/task, immutable source commit, branch/write paths, command/network allowlists, issued/expiry/revocation, disposable environment identifiers, resource/time/cost caps, implementer and distinct reviewer, evidence directory and cleanup permissions. Pinned MariaDB release/image digest or binary hash, InnoDB/collation/SQL mode/isolation level, migration/toolchain lockfiles and expected commands must be reviewed then; none is selected/installed by this specification. Refuse to run with missing fields, mismatched hashes, unavailable authorization, expired capability or unresolved task eligibility.

Use a uniquely named disposable instance/schema for one run, an ephemeral least-privilege app account and separate migration/readback identities. Network restricted to the authorized local test endpoints; no existing database, real identity, central provider, production secret or customer record. Synthetic fixture identity is explicitly labeled and cannot satisfy PLAT-001 provider admission. No real bootstrap or grant policy is silently introduced by fixtures.

## Fixture manifest

| Fixture | Definition |
|---|---|
| Organizations A/B | Fictional active organizations with separate IDs/epochs; legal identifiers absent |
| Branches A1/A2/B1 | A1 code HQ, A2 WEST, B1 HQ; version 1, ACTIVE; inactive A3 reserved code OLD |
| Vacant race namespace | For each fresh C1 fixture, canonical RACE01 is absent in both A and B; verify zero rows/reservations by authoritative before-state readback before releasing any worker |
| Users and memberships | AOwner, AReader, AEditor, BOwner, MultiAB, RevokedA, Unmapped, PlatformOnly; fictional issuer/subjects, distinct local users/memberships |
| Explicit grants | AOwner org branch read/create/update; AReader read A1 only; AEditor update/read A1 only; BOwner B only; MultiAB separate disjoint grants; RevokedA revoked; PlatformOnly no local grant |
| Versions | Branch v1; concurrency grant v4 with recorded membership authz_version/org epoch; expected pre/post counters in manifest |

IDs allocated by the future seed procedure, recorded as decimal strings in a fixture manifest; do not hardcode real IDs. E3-authorized revoke/regrant scenarios remain conditional synthetic interfaces, not grant-admin endpoint permission.

Each concurrency case and each repetition starts from its own fresh isolated fixture baseline with recorded before-state hashes/counters; no case inherits another race's code reservation, branch version or revoked grant. C1 uses vacant RACE01 rather than seeded HQ. Keep occupied-code negative N1 separate: attempt another A/HQ against seeded A1/HQ, expect conflict and no new branch/success audit/outbox; it has no winning create. B/HQ remains an independently occupied namespace in that negative.

## Disposable MariaDB verification sequence

1. Record empty-instance identity/config/source hashes; reject any foreign schema/data. Apply reviewed migrations, inspect actual FK/unique/CHECK/index definitions, seed fixtures and record deterministic row counts/keys. Assert two orgs may each own HQ, foreign composite grant references fail, invalid scope/target/version fail, required fields and normalization boundaries are enforced.
2. Run DATA-P1/P2 and DATA-A1..A5. Positive name-only edit increments branch version; code PATCH rejects even if supplied unchanged. Inactivation test only after E4 resolution: code remains reserved. Direct constraint probes use the separately authorized test identity and are clearly separated from application authorization evidence.
3. Exercise deterministic barriers for each race below; retain connection/transaction identities, ordered barrier releases, committed state, response and trace IDs. Use bounded deadlines; a timeout/deadlock is a recorded result, never a pass by absence of visible corruption.
4. Inject failure before/after branch update, audit append, outbox append and command receipt persistence. A rolled-back command leaves no mutation, success receipt or committed success audit/outbox. Retain safe failed-request evidence separately. Lost-response simulation after commit must replay the same authorized outcome without duplicate transition.
5. On disposable data only, rehearse migration down/up/seed and compare reviewed schema/invariants, including constraint restoration. Record destructive behavior explicitly; rollback rehearsal is not a production recovery guarantee. No test can pass merely because rollback deleted the fixtures.

## Actor and operation verification

Expand every design actor row across list/detail/create/name-update and unsupported code/state/grant operations. For each allowed operation, verify exact scope, fields and attributable audit; for each denied operation verify response plus no protected DB effects. AReader sees only A1 before pagination/counts and cannot update/create; AEditor updates only A1; AOwner never accesses B; PlatformOnly and Unmapped gain no local rights. MultiAB cannot union A grants into B. Unknown role/operation, forged owner/org fields and missing auth default deny.

Foreign B1 and forbidden A2 receive equivalent safe not-found shapes for AReader; permission error ordering must not disclose foreign existence. Reject malformed/filter/cursor inputs; cursors cannot cross org/filter/scope. Repeat all checks after membership revocation, grant revocation, org inactivity (when policy approved), cache staleness and authorization-store failure. Replayed command outcomes are reauthorized before disclosure. Websocket/export/job paths require separate actual surfaces and evidence before any broader claim; absent surfaces are NOT_TESTED, not passes.

## Concurrency and replay cases

| Case | Controlled ordering | Required result |
|---|---|---|
| C1 duplicate vacant code | On a fresh baseline read back A/RACE01 and B/RACE01 absent; two A creations normalize race01/RACE01, release together; independently create B/RACE01 | Exactly one A commit, other scoped conflict; B/RACE01 succeeds independently; one new row per org, matching successful audit/outbox, no orphan success evidence |
| C2 stale branch edit | Two reads v1, first commit then second compare | First v2, second 409; no overwritten name or extra transition |
| C3 revoke wins | Revoke locks/checks/commits before business write's authoritative check | Grant version 5 + incremented authz tokens; later write denies despite stale cache |
| C4 business write wins | Write completes permission-guarded transaction before revoke | One valid write then revoke; subsequent write denies; no claim of retroactive undo |
| C5 stale grant administration | Two admin intents expected grant v4; one commits first | One transition v5; loser conflict with no state/token/audit/outbox effect; regrant at valid v5 becomes v6 if policy approved |
| C6 command replay | Same actor/org/key/fingerprint concurrent + lost response | One transition, consistent authorized result; differing fingerprint conflicts; revoked actor receives no stored outcome |

No row locks alone prove optimistic token semantics; both expected-version checks and committed counters must be read back. Record any deadlock victim/retry under bounded approved retry policy, retaining the first failure. Repetition count and interleavings must be fixed in the future capability/test plan, not invented after results.

## Receipt and cleanup contract

Each case receipt must include run/project/source/task IDs, capability hash, actual implementer/reviewer identities, fixture/config/schema hashes, case ID, NOT_RUN/PASS/FAIL/BLOCKED outcome, timestamps/duration, actual command/exit code, safe request/response and request ID, pre/post scoped DB assertions, concurrency ordering, audit/outbox/command counts, artifact checksums and qualifications. No raw token/password or real identity in evidence. Preserve original failures and linked correction receipts append-only. Independent reviewer examines exact source, cases and evidence; implementer cannot accept their own task.

Cleanup must reference the recorded exact instance/schema/ephemeral accounts/processes and resolved workspace paths. Before removal verify ownership/run ID and target containment; no wildcard, shared DB or inferred resource deletion. Stop only owned processes, revoke/drop only declared test credentials/schema, verify ports/processes/resources closed and retain receipts/hashes outside disposable storage. Failed cleanup produces NEEDS_RECONCILIATION and blocks another run until resolved; never erase failed evidence to claim cleanliness.

## Unresolved decisions and next permitted step

E1 bootstrap/initial-owner verification; E2 platform support access; E3 owner/grant delegation/regrant authority; E4 lifecycle/retention/deletion; E5 actual issuer/revocation/outage contract remain unresolved. Mark related runtime cases BLOCKED_POLICY, not skipped-pass. Proposed immutable code is a narrowed design choice, not policy signoff. Supervisor must separately resolve checkpoint/dependency eligibility. Next permitted step is independent L1 review of this specification and policy dispositions. No runtime or original acceptance is requested here.

## Correction lineage

Initial specification remains in commit `4aae7f8da127c642ca1c5c45514fa8c77279f9c7`, original file SHA256 `9692fcaed7730d7f6bbfce344887785c3c05894f3d2e992bc16a3115c82cec17`. Supervisor relayed independent exact-hash L1 disposition NEEDS_CORRECTION_DESIGN_ONLY with P2 SEC-VERIFY-001 (seeded A/HQ made C1's winner impossible) and SEC-VERIFY-002 (missing OPS evidence row). Revision 2 addresses these via vacant RACE01/before-state/fresh per-race fixtures plus separate occupied-HQ negative, and an explicit source-aligned OPS row marking evidence absent. Findings are pending independent closure, not self-certified passes. The original review/history and qualified-pass design snapshot are preserved; no original acceptance, DAG/checkpoint adoption or runtime authority is changed.
