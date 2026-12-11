# SEC-001 E5 Auth source handoff mapping

Latest reconciliation: the 23 November 2026 supplement below supersedes earlier availability statements only for the source-supported facts it names. Earlier observations and their limitations remain history.

21 November 2026. L1 documentation only, actual mapper Security lead chat 01a1e917-3e17-79a3-bee4-3cf78d949a5a. Supervisor chat 01a1e546-71f7-7681-bf11-c8196bedabff relayed the IEOSUIA Auth lead's documentation-only source audit. Full source text was not transferred; Security did not inspect the Auth repository, verify its files or call its provider. Findings below are attributable source-report observations, not independently verified runtime behavior or service guarantees.

Existing work order 9dcfd5c7-42a4-4440-8d9a-9a6d49712128 read at v31: OPEN. SPEC FAILED v8, DATA/PERM PROPOSED v1. No task acceptance, grant or scope transition is made.

## Provenance supplied by Auth through supervisor

| Source | Reported pin |
|---|---|
| Repository commit | 189f7535068153eff8e62551f2c41808d815ccc2 |
| OIDC.php | e534694dfe41f9c95a83c9c2243e2c861a9aaeae14845e21848b90bf602f9334 |
| AuthorizationRequest.php | 38cd3898cf50c28ed5b2d7ce4d5f28ec077c88080983b8f2293a84a55fd39ba8f |
| index.php handlers | fb21c9b149a43b32b178913a932e895a5e70bd9ea070c9dd0ff867b72325e3c0 |
| Identity migration | dd6d2681def10e5503ccb4b249e2ded21ba5c959991f913804de185d39b4cd15 |
| Reconciliation document | c81d067ef8bfe3b98516cdc4a4b1b404a8674f4b98a120ff79effb552e01012c |

Auth explicitly reported later worktree changes, so the commit alone is not a complete pin. These file hashes identify the reported observations; they are not Security-computed hashes, a complete source-tree manifest, a deployed-version binding or a raw-response receipt. Exact inspection/receipt timestamps were not supplied; the mapping date is not substituted for them. No secrets or client credentials were received.

## Eight-field E5 reconciliation

| E5 field | Supported in the reported inspected implementation | Still unavailable / Security implication |
|---|---|---|
| Source/version, issuer/environment | Configured canonical HTTPS issuer; production configured https://auth.ieosuia.com; source pins above | No attributable Security dev/staging issuer or deployed-source binding. Production setting is not authorization to use production |
| Audience/signature/keys | aud equals exact OAuth client ID; RS256 JWT, kid and JWKS discovery | No registered Security client/client ID/audience. Rotation schedule, overlap/cache/emergency SLA absent. Do not invent discovery URLs or accept another client's audience |
| Subject/local identity | Immutable sub central account UUID; identity key (iss, account_type, sub); unique local account-link constraints; collision fail-closed/operator reconciliation | Security must define/review its own supported local-link interface and account_type handling. Existing synthetic actor DTOs are not an implemented central-user link; no automatic account linking |
| Claim authority | email/name are profile only; application is client app slug; access_level is application entitlement/admin role; token_version is revocation generation | None establishes Security company membership, ownership, grants or allowed branch scope. No claim-to-company-role escalation |
| Selected organization | Auth reports no organization/tenant/selected-org claim or binding; Security must resolve own membership and bind selection server-side | Provider org binding remains UNSUPPORTED. Local authoritative org-selection implementation is missing; never treat application/access_level as an org ID or membership |
| Expiry/session invalidation | Access/ID tokens 300 seconds; central browser inactivity 30 minutes; admin timeout default five minutes. Password/admin changes revoke refresh material/increment token generation | Generic Security refresh-token support unavailable. Browser/admin session durations do not prove immediate JWT invalidation or a Security refresh flow |
| Revocation/current checks | Current userinfo revalidates status, verification, token_version, entitlement and access level | No formal revoke/disable SLA or generic back-channel event. JWT-only consumers may retain access for remaining five-minute token lifetime. No immediate revocation claim |
| Outage behavior | Handoff directs fail closed for new authentication, org switching, elevation and privileged actions when issuer/JWKS/token/userinfo validation unavailable | No availability, offline-authorization or fail-open policy/guarantee. Do not infer cached permissions authorize access or relax existing local fail-closed design |

The former eight-row UNAVAILABLE inventory is preserved as the earlier observation. This handoff provides PARTIAL_SOURCE_DOCUMENTATION for several fields, not full E5 closure. Security-specific issuer/environment/client audience, key-management details, supported refresh choice, revocation contract and outage/availability details remain blocked or explicitly unsupported.

## Local design delta only

1. Keep identity and local authorization separate. A validated identity key must map to one authorized local account, then active local selected-org membership and scoped operation-bearing grants. No email/name matching or application/access_level-to-owner inference.
2. Record the proposed identity link tuple as (iss, account_type, sub) pending exact Security contract/source review. This is a documentation interface candidate, not a change to the frozen model or four policy source files. Reject ambiguous/colliding links; do not create an implicit owner or merge identities.
3. Every future token-validation path needs the exact registered Security audience and admitted issuer/environment. Their absence blocks real identity integration; another product's client is not an alternative.
4. Plan authoritative current checks and local authorization re-resolution for sensitive operations. userinfo findings are source-reported and need separately authorized sandbox verification; token_version must actually be checked before it supplies revocation protection. The 300-second JWT window is a limitation to expose in future tests and policy, not permission to ignore revocation.
5. Fail closed on missing identity validation/current authorization for new authentication, org switch, elevation and privileged actions. Existing local authorization-store failure remains a denial/unavailable response. No offline/fail-open mode is introduced. All new tests remain proposed/NOT_EXECUTED.

## Small remaining contract tasks

| Task / accountable party | Exact documentation acceptance | Status |
|---|---|---|
| Security-specific client/environment contract — supervisor obtains from Auth authority | Supported nonproduction issuer/environment, exact client ID/audience, supported flow/refresh disposition and applicable configuration references; no credentials needed in L1 packet | BLOCKED_EXTERNAL; registration is not requested/executed by this mapping |
| Key/revocation/outage disposition — Auth authority via supervisor; product/security owner approves residual policy | Explicit supported rotation/cache/overlap/emergency behavior, revoke/disable semantics/SLA or explicit unavailable status, required current-validation behavior and failure policy; no invented service guarantee | PARTIAL_SOURCE_DOCUMENTATION; operational guarantees absent |
| Local identity/organization interface delta — Security lead, future distinct assigned reviewer | Document exact identity tuple, collision refusal, authoritative org selection and claim non-authority; bind subsequent design changes to the supplied supported contract | Mapping prepared here; no fresh independent review claimed or repeated |

Smallest next actionable L1 step: supervisor obtains Auth authority's supported Security-specific nonproduction client/environment contract or explicit unavailable disposition, and confirms the key/revocation/outage gaps above. An actual client registration or environment change requires its own authorization; this note does not instruct an operator to register one. The lead can then refine only the local identity-link/org-selection design delta for an explicitly assigned distinct review. Do not repeat unchanged model/spec/transaction reviews.

## Preserved boundaries

Owner E1–E4 design choices remain operator-assisted onboarding, no support bypass/workflow, deferred ownership/grant administration and active-only exclusions. E1 verifier/evidence/fraud-recovery details, E3 future authority and E4 retention/purge remain unresolved. The owner's supervisor approval covered those four selections; E5 obtain-contract coordination was a supervisor next-action, while this chat separately contains the direct owner instruction to send the E5 list.

Original failed job, three original receipts, retained-draft artifact pass and completed qualified design/source dispositions remain unchanged. Earlier audit and E5-unavailable snapshots are historical, not deleted. Frozen design, verification spec, transaction proposal and policy source are untouched. No dependency acquisition, source-grant extension, policy activation, provider runtime/credentials, launch or deployment. Product runtime HOLD.

## Source-contract supplement — 23 November 2026

The owner identified **Ast IEOSUIA Auth** as the accountable workstream. Supervisor chat 01a1e546-71f7-7681-bf11-c8196bedabff retrieved its attributable handoff from the existing chat **IEOSUIA Auth**, ID 01a06a2e-fc73-7cc2-b796-dc3c46c2644c, and supplied the following details to this Security chat. Security has not opened that project's repository, verified its source bytes, contacted a provider or registered a client. This is a source-report mapping, not an independently verified runtime/service contract. The exact deployed source/environment binding and original inspection timestamp are not supplied.

The handoff retains commit 189f7535068153eff8e62551f2c41808d815ccc2, qualified because the commit alone is not the full worktree pin. The exact reported paths clarify the earlier abbreviated labels, including the case of Oidc.php:

| Reported Auth source path | SHA256 supplied by supervisor |
|---|---|
| apps/auth/src/Oidc.php | e534694dfe41f9c95a83c9c2243e2c861a9aaeae14845e21848b90bf602f9334 |
| apps/auth/src/AuthorizationRequest.php | 38cd3898cf50c28ed5b2d7ce4d5f28ec077c88080983b8f2293a84a55fd39ba8f |
| apps/auth/index.php | fb21c9b149a43b32b178913a932e895a5e70bd9ea070c9dd0ff867b72325e3c0 |
| apps/auth/database/migrations/001_identity_foundation.sql | dd6d2681def10e5503ccb4b249e2ded21ba5c959991f913804de185d39b4cd15 |
| apps/auth/docs/shared-application-contract-reconciliation-20261116.md | c81d067ef8bfe3b98516cdc4a4b1b404a8674f4b98a120ff79effb552e01012c |

### Current eight-field disposition

Every supported entry means **supported by the attributed inspected-source handoff**, not sandbox acceptance or a provider guarantee beyond the reported behavior.

| Field | Source-supported facts | Remaining blocker / Security obligation |
|---|---|---|
| E5-1 provenance, issuer, environment | Source identities above; configuration-bound canonical HTTPS OIDC issuer; production auth.ieosuia.com | PARTIAL_SOURCE_DOCUMENTATION. No Security-specific nonproduction issuer/environment or deployed-byte binding. Production configuration is not authority to call production |
| E5-2 audience, token verification, keys and login protocol | aud is the exact OAuth client ID; RS256 JWT with typ/kid and RSA JWKS n/e. Authorization-code flow with PKCE S256, exact callback allowlist, state, optional nonce and single-use codes valid five minutes | PARTIAL_SOURCE_DOCUMENTATION. Security client ID/audience and callback/logout registration are absent. Key rotation cadence, overlap, cache policy and emergency SLA remain unavailable. No callback URI, discovery URL, refresh flow or client settings are invented |
| E5-3 subject/local identity | sub is central account UUID; stable key (iss, account_type, sub); account-link uniqueness and fail-closed collisions; no automatic merge/relink | SOURCE_SUPPORTED_DESIGN. Actual Security local linkage, account_type validation and operator reconciliation procedure are unimplemented/unverified; no email matching, implicit merge or owner bootstrap |
| E5-4 claim authority | Email/display name are profile only; application denotes client app, access_level app entitlement/admin level, token_version revocation generation | SOURCE_SUPPORTED_DESIGN. None establishes company ownership/membership, branch scope or operation rights. Security must re-resolve authoritative local permissions |
| E5-5 organization binding | Auth supplies no generic organization/tenant/selected-org/membership/role claim; Security owns server-side organization membership and selection binding | PROVIDER_UNSUPPORTED_LOCAL_DESIGN_REQUIRED. This is a known boundary, not an unspecified claim to guess. Existing local design remains proposed; real org selection/isolation has no runtime proof |
| E5-6 code/token/session/refresh lifetime | Single-use authorization codes five minutes; access/ID tokens 300 seconds; customer inactivity 30 minutes; admin session default five minutes | PARTIAL_SOURCE_DOCUMENTATION. Generic Security refresh-token support and its registration/environment remain unavailable. Session timeouts are not proof of immediate JWT invalidation |
| E5-7 revocation/current status | Logout/password reset/admin changes revoke reusable server credentials; userinfo rechecks account/client status, token_version and entitlement/access. Already-issued JWTs are not synchronously recalled; JWT-only access may last until the remaining five-minute expiry | PARTIAL_SOURCE_DOCUMENTATION. No formal disable/revocation SLA, back-channel logout/event or accepted Security current-validation behavior. No instantaneous-revocation claim |
| E5-8 availability/offline/outage | Handoff directs Security to fail closed on auth/JWKS/userinfo validation outages; existing local design retains that rule | BLOCKED_EXTERNAL for a supported availability/offline contract. No offline grace or fail-open policy. The Security fail-closed requirement is not a measured provider availability promise or an implemented adapter |

### Bounded change to L1 design and future acceptance

This supplement refines the existing identity boundary without changing frozen model/schema/transaction bytes. A future Security auth design must bind the supported issuer/environment and exact registered audience; validate token algorithm/key/type and claims under the accepted contract; use code+PKCE S256 with allowlisted callback/state and nonce when applicable; and map the complete identity tuple to one local identity before checking current selected-org membership and scoped grants. No actual adapter, endpoint, schema, login, token/session or provider test is created by this mapping.

Future design oracles, all NOT_EXECUTED: wrong issuer/audience/key/type, bad PKCE/state/callback, reused or expired code, ambiguous account link and profile-only role escalation must refuse; local org switching must not union foreign permissions. Revocation/outage scenarios must distinguish current userinfo/local authorization denial from the remaining lifetime of a JWT-only path. They must not replace original acceptance criteria or claim acceptance from documentation. Exact validation rules and unresolved provider choices still require an attributable contract and independent design review of changed material before implementation admission.

Smallest next documentation input from the accountable Auth authority via supervisor: an explicit Security nonproduction client/environment disposition covering client ID/audience and callback/logout allowlists, supported refresh choice, and key/revocation/outage gaps as supported values or explicitly unavailable decisions. **Obtaining that disposition is not authorization to register a client, create credentials or call a provider.** Local organization binding remains Security's design responsibility rather than a missing generic Auth claim to fabricate.

Existing work order was read at v36 OPEN on this turn; SPEC FAILED v8 and DATA/PERM PROPOSED v1 remain unchanged. E1 operator-assisted provisioning approach, E2 no support bypass, E3 deferred ownership/grant administration, E4 active-only/no rename/delete/history with retention unresolved remain intact. E1 verifier/evidence/fraud-recovery specifics, E3 future authority and E4 purge/retention decisions remain pending. No new independent review of this L1 supplement is claimed; completed prior reviews are reused within their original bounds. Failed jobs/receipts, source-write deviations, guard-test provenance and all original gates remain preserved. No dependency exception, Auth registration, credential/provider/runtime action or deployment.
