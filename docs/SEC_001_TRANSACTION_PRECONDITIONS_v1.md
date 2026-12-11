# SEC-001 transaction order and operation preconditions

18 November 2026. PROPOSED L1 design, actual author Security lead Codex chat `01a1e917-3e17-79a3-bee4-3cf78d949a5a`. No independent review of this refinement is claimed. Work order `9dcfd5c7-42a4-4440-8d9a-9a6d49712128`; project SECURITY_OS / PM `8cf0a2c0-02e2-59b7-ae30-00857be3b495`.

Unchanged pins: reviewed model SHA256 `6ad2b853dc6683c3fb72b72ea24d71d690dd9900b81eebc3f3909f0381685485`; reviewed verification spec `8a66177d91bcc866aa5446f8eb6531887314ee2120e0ff4256bccb7ea538ea57`; source manifest `46ab2e2af5c569230a30cb486d7bb636644ca3bb49c9b6134465aa406da41c7e`; original plan `357c7b788b3172fabffc34850f8daafc41ffdf322c72db2333f728c845f593d0`. Original SPEC remains FAILED v8, DATA/PERM PROPOSED v1. This document neither changes those states nor grants a DAG exception, checkpoint adoption or runtime authority.

## Deliberately bounded serialization proposal

Use one organization row as a serialization gate for this small slice. Every branch mutation and every local authorization-state mutation affecting that organization takes an exclusive organization lock first. A scoped read takes a shared organization lock before authoritative authorization and resource reads, materializes only its authorized response and releases within the transaction. Shared reads do not upgrade locks; a subsequent command begins a new transaction with the exclusive gate. This trades per-organization write throughput for a simple initial correctness model; no load or MariaDB behavior is claimed proven.

Lock hierarchy for one selected organization:

1. Existing organization row, exclusive for commands/revocation, shared for scoped reads. No cross-organization transaction or global bypass in this slice.
2. Actor and any affected target memberships, by ascending membership ID; query and lock through selected organization keys only. Unknown/missing membership denies without creating a placeholder.
3. Relevant effective actor grants and any target grant, ascending grant ID, again within selected organization. Effective permissions are the union of eligible grant operations within each grant's own org/branch scope; never an unscoped union.
4. Target branch or ordered visible branch set, using (organization_id,id), ascending ID for multiple rows. For create, absence is not a fabricated row lock: the exclusive organization gate serializes cooperating creators and the scoped unique code constraint remains the integrity backstop.
5. Command receipt key (org,actor,operation,key digest), if supplied/required; mutation audit/outbox records are appended in the same transaction after all preconditions. No provider call, websocket send or other external wait while holding locks.

Reads of membership/grant/resource state must be authoritative current reads suitable for the chosen transaction isolation. Do not resolve permission once in a stale repeatable-read snapshot and reuse it after acquiring the gate. Exact MariaDB release/isolation/locking syntax and query plans require later review and admitted runtime evidence; no SQL is provided/executed here.

All writers to org/membership/grant state, including future administrative jobs, must use the same organization-first protocol. Direct bypass writers would invalidate the revocation guarantee; they are not assumed safe. Cross-feature adoption must be explicitly reviewed. Lock timeout/deadlock aborts the whole transaction; no partial success or silent retry. A future retry needs its approved bounded policy and an appended first-failure receipt.

## Common checks and safe denial order

Verify identity through the future admitted identity boundary; select only an organization associated with an active local membership, rather than trust a client owner/role field. Missing/invalid identity returns 401. A foreign/unknown organization selection returns an indistinguishable safe denied/not-found outcome under the reviewed API contract, with no org enumeration. Authorization-store failure returns safe 503, never cached permission fallback.

After the gate, recheck active org, membership and current grants. A target branch lookup is scoped before disclosure or version/state comparisons; foreign, missing and forbidden branches share the safe 404 shape. Reject unsupported/writable fields only after identity/operation/scope checks so validation cannot reveal foreign data. A generally missing operation right is safe 403. Do not emit target code/state/version in denied bodies. Exact error precedence remains a contract-review subject, not deployed behavior.

## Operation-specific preconditions

| Operation | Required state and permission | Commit or read outcome |
|---|---|---|
| Own-org summary | Active selected membership and explicit organization-summary permission | Minimal approved fields only; no owner/grant enumeration |
| Branch list/detail | Explicit branches.read and allowed branch set; historical read excluded pending policy | Apply scope before ordering, pagination and counts; cursor binds org/filter/scope and is revalidated per request |
| Create branch | Active org/membership; org-scoped branches.create; code/name allowlist; proposed required Idempotency-Key | Normalize immutable code, scoped uniqueness, insert v1 plus one transition audit/outbox and success receipt in one commit |
| Name update | Active/visible branch, explicit branches.update in its scope; name-only body, expected branch version | New intent requires current version; actual name change increments once; code/org/state fields rejected, stale conflict changes nothing |
| Deactivate/reactivate | E4 owner policy unresolved; no executable operation admitted | Denied/excluded; hypothetical future transition must retain code/history and require explicit state permission/version |
| Revoke/regrant | E3 owner policy unresolved; interface only | Any future approved operation compares target grant version, increments grant/membership/org authz tokens atomically with audit/outbox; no stale effects or version reset |
| Bootstrap/owner/support access | E1/E2/E3 unresolved | Excluded, no provisioning or cross-company bypass inferred |

An ordinary no-op name update at the current version returns unchanged state without a new domain transition audit/outbox; request observation can be logged separately. This is a refinement proposal needing review. It does not change the original requirement for attributable privileged changes. Grant already-revoked no-op follows the reviewed model.

## Replay versus a new command

Compute a canonical fingerprint from operation, target resource (where applicable), normalized allowed fields and original expected version. Server-bind actor/org/key/operation; never accept client substitutions. Reauthenticate and recompute current effective scope before looking up or returning a stored result. A receipt is never an authorization grant.

If a committed success receipt exists with the same fingerprint and current access permits disclosure of that outcome, return that original outcome without applying the mutation again. The original expected version is part of the fingerprint, but is not compared against the now-incremented resource as a new intent; otherwise a lost-response retry would incorrectly fail. Current revocation, scope loss or excluded historical access refuses disclosure. A changed fingerprint under the same key yields 409 IDEMPOTENCY_CONFLICT after current authorization.

If no receipt exists, check current resource/version/state and run the new mutation; success receipt/audit/outbox/effects commit together. A rollback leaves no committed success receipt. PATCH without a key remains a versioned new command: after a lost response it may conflict and requires an authorized read/reconciliation, not an invented exactly-once guarantee. Receipt retention/expiry and any key-reuse window remain E4 decisions; no automatic receipt purge or key reuse is proposed.

## Explicit planned races and replay examples — NOT_EXECUTED

Each case uses its own fresh fictional A/B fixture; no case inherits another's branch versions, code reservations, receipts or revoked grants. Barriers, pre/post rows, response/request IDs and transition counts must later be captured by separately authorized tests.

| ID | Controlled interleaving | Required future oracle |
|---|---|---|
| TX-01 | Verify A/RACE01 and B/RACE01 vacant. Two A creates with different keys normalize race01/RACE01; B independently creates same code | One A success/one scoped conflict; B success; one transition per successful row; losing A leaves no success receipt |
| TX-02 | Two name edits expect branch v1; first acquires A gate/commits before second | First v2; second version conflict with no extra transition/effect |
| TX-03 | Two identical POST intents share actor/org/key; first commits, response is lost; second acquires gate | Same original outcome, one branch/audit/outbox/success receipt; no second mutation |
| TX-04 | Same key follows TX-03 but different name/code fingerprint | Conflict, original receipt/effects intact; no overwritten intent |
| TX-05 | Branch read/write permission revoked under A exclusive gate before later branch command checks | Later command denies despite cached rights; grant and authz counters increase only for approved revocation |
| TX-06 | Business write wins A gate, commits, then revocation commits | One authorized earlier mutation; subsequent commands deny; no false retroactive undo |
| TX-07 | Shared scoped read begins before exclusive revocation, materializes allowed data, completes; later page begins after revocation | Earlier read may be valid, later page denied. Already returned/in-flight response cannot be recalled; no instantaneous transport revocation claim |
| TX-08 | Future E3-authorized revoke and regrant both expect grant v4 | At most one effective transition to v5; stale loser changes no grant/authz/audit/outbox; later approved current-token regrant advances, never resets |
| TX-09 | Inject error after branch change but before success receipt/audit/outbox commit | Full rollback; retry sees no committed success and reevaluates current authorization/version; original failure retained |
| TX-10 | Original accepted command exists; actor revoked or branch access lost before replay | Deny stored outcome disclosure, no repeated effects; receipt presence leaks no target details |

## Remaining decisions and smallest next step

E1 bootstrap/first-owner proof, E2 support access, E3 delegation/last-owner/regrant administration and E4 lifecycle/historical visibility/retention remain owner-required. E5 exact issuer/subject/revocation/outage admission remains an unresolved technical identity contract; no identities or evidence acquired here. Unknown policies are exclusions, not implied allowances.

Smallest next task: independent L1 review of this exact gate hierarchy, no-op refinement, receipt-versus-new-intent distinction and TX-01..10 oracles against the pinned model/spec. Only then revise this separate refinement; frozen reviewed snapshots remain unchanged. Original runtime/company-scope/signed review evidence remains absent. Acquisition helper, external actions, source adoption, database/runtime/model execution and consumed worker cases remain held. Actual author is this lead chat; no human assignment is implementation/review evidence.
