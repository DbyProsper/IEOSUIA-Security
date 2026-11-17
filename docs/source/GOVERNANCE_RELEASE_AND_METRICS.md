# Governance, release evidence and measurement

## Separation of decision authorities

- **Owner/product steering:** budget, market, subscription/fees, emergency policy, legal/privacy scope, release and activation.
- **Architecture lead:** bounded implementation design, dependency review and API contract choices within accepted architecture.
- **Security/privacy reviewer:** independent security and personal-data assessment; can stop unsafe rollout.
- **Financial reviewer:** authorized payment, rent, deposits and owner-statement controls; no financial acceptance by code-only checks.
- **Operations/safety owner:** panic/dispatch delivery model, guard safety fallback, on-call, service objectives, controlled drills.
- **Implementation engineer:** implementation and self-tests; not sole accepter.
- **Independent QA/reviewer:** actual test/DB/device evidence and scoped acceptance decision.
- **Autonomous Project Manager:** scheduling/orchestration within bounded approval; cannot approve its own restricted change.

## Release acceptance

**R0 — Design signed:** business workflow, actor matrix, API contract, data design, threat model, planning uncertainty and approved scope.
**R1 — Code accepted in development:** source, migrations, correct financial/safety invariants, test fixtures, CI, independent review.
**R2 — Integrated sandbox:** actual IEOSUIA provider API sandbox, negative auth, lost/replayed request, cross-tenant isolation, full UI/mobile flow, operational evidence.
**R3 — Preproduction:** production-shaped load, backup/restore, key rotation, data privacy review, observability, incident drill, browser/device/accessibility matrix, actual rollback rehearsal.
**R4 — Explicit launch:** owner approves exact version, tenants, flags, environment, capacity, support owners and date. No auto launch.

**Release refusal conditions:** P0/critical security defect; tenant leakage; unreviewed SOS failure; unbounded offline access; money mismatches; unverified bank/payments contract; no restore validation; unowned incident alerting; undocumented retained credentials; failing essential regression; absent authority evidence.

## Decision queue fields

`decision_id, project_id, reason, options, recommendation, evidence_url, risk, budget_impact, schedule_impact, deadline, default_action=PAUSE, required_approver, approved_by, approval_timestamp, expiry, applied_revision`.

## Task completion denominator

Use `accepted/(planned active-scope)` and show both numbers. Separate features from tasks. Do not move unbuilt work out of denominator without owner-approved scope revision, and never report high-risk test stubs as delivered features. Weighting by estimated hours is allowed only if the dashboard shows both weighted and unweighted completion.

## Monitoring and operational objectives

Define SLOs with owner signoff during discovery, not invented promises: SOS acknowledgment/responder dispatch, GPS/attendance freshness, alert delivery, rent posting/reconciliation, payment webhook latency, maintenance SLA and customer API availability. Data for dashboards must be from timestamped real events, with synthetic test events clearly labeled.

## Security and South African compliance review gates

Assess applicable POPIA privacy controls, location monitoring/employment obligations, private-security rules, consumer and property rental law, access-control/visitor data and lawful financial recordkeeping with qualified reviewers before production. This is a planning gate, not legal certification or a claim that the product's workflows already comply. Avoid storing full ID documents or precise live employee location without approved consent/policy, access, retention and audit design.

## Budget and AI-run safeguards

No unspecified budget is treated as unlimited. Require explicit cost/time/token caps per dispatched execution, max retries, max concurrent branches and allowed file paths. Use safe pause and owner escalation for missing capability or exhausted cap. Track provider spend as actually billed rather than guessing from token estimates.

## Required independent evidence

For each feature: versioned code hash/PR, MariaDB migration/rollback proof if relevant, API contract negative tests, actual UI/device path, permission matrix and cross-company denial, external API sandbox receipt where relevant, regression command/exit, reviewer decision, unresolved qualifications, monitoring/operational handoff.
