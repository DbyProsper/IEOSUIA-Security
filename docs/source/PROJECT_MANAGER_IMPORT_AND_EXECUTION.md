# Project Manager import and autonomous execution contract

## 1. Source of truth

**Canonical pack:** `import/portfolio_full.json`, version 1.0.0. Any actual PM import uses an adapter derived from the real PM API/schema, not fabricated endpoints. No repository schema or direct PM write interface was verified from this chat session.

**Import sequence:** portfolio → projects → phase milestones → features → tasks → dependency graph → roles/reviews → risk register → metrics → automation rules. Preserve IDs in `external_id`, never regenerate on retry. Run a dry-run validation first, then stage immutable import hash and explicit owner consent for writes. Read back counts and links; record imported revision ID, post-import checksum, failed records. Re-import is UPSERT keyed by external_id and version rather than duplicate creation.

**Expected initial readback:** 2 projects, 12 milestones, 100 features, 879 tasks, 1227 dependency edges, 8 shared admission tasks, 12 risks. 640 API method candidates are design proposals, not independent projects/tasks.

## 2. Minimum capabilities to verify in Project Manager

| Capability | Verification required | If absent |
|---|---|---|
| Project/epic/feature/task hierarchy | Create/list/update external-ID mapping and nesting | Use tags/custom fields with stable hierarchy IDs |
| Dependencies | Write and read back finish-to-start edges with cycle refusal | Maintain in supervisor-owned relational map; block execution |
| Workflow state machine | Proposed→Ready→Active→In Review→Accepted; Blocked and Cancelled | Implement before auto scheduling |
| Review/approval objects | Distinct implementer/reviewer, immutable decision evidence | Human owner gate; no auto-acceptance |
| Work execution adapter | Actual Codex worker, repo permission, isolated runtime, resource caps | AI may plan, but cannot report code execution |
| Background scheduling | Durable queue, lease, watchdog, expiration, retry and recovery | Manual trigger only; no autonomous-running claim |
| Events/observability | Audit every change and outcome; webhook/event idempotency | Add durable event inbox/outbox first |
| Evidence links | Real run/test/PR/commit/artifact reference plus result | Status remains In Review or Blocked |
| Policy enforcement | Server-side capabilities, deny production access unless approved | No autonomous worker execution |

## 3. Autonomy decision rights

- **L0 Observe:** read status, run reporting and detect blockers.
- **L1 Coordinate:** refine a feature into 1–8-hour tasks, prioritize ready unblocked work, sequence dependencies, request actual reviewer evidence and report daily.
- **L2 Execute approved safe work:** only after an owner-signed run capability specifying repo/branch/files, model/provider, runtime, budget, expiry, allowed actions and audit sink. Create PRs and run disposable tests; cannot merge an unreviewed change.
- **L3 Owner approval:** expanding scope, replacing architecture/language/database, raising budget/capacity, changing security/privacy/emergency/finance rules, activating real external integrations, executing non-disposable migration.
- **L4 Explicit consequential action:** production/staging release, customer activation, money movement, live communications, real GPS surveillance, private data export/destruction, production credential operations.

**Separation of duties:** an implementation agent cannot be the sole independent reviewer or approve its own scope expansion; PM cannot transform a L3/L4 request into its own approval.

## 4. Durable supervisor loop (proposed)

```
for each scheduled run with active lease and signed capability:
    reconcile project/task records with real source, CI, tests and review receipts
    mark stale/running tasks 'NEEDS_RECONCILIATION' after lost worker heartbeat
    identify blockers, new risks, dependency changes, test regressions
    update only within approved scope, preserving accepted baseline
    rank READY work by safety criticality, dependencies, priority, cost, skill and WIP cap
    dispatch bounded individual approved task to scoped worker
    collect actual execution receipts and immutable artifact refs
    independently verify acceptance and record review outcome
    if failed: retain evidence, create defect, request bounded fix or escalate
    if all exact feature gates passed: request independent acceptance
    publish daily progress, blockers, burn-up and owner approval queue
    stop when lease expires, costs exhausted, safety trigger fires or approval required
```

**Not a promise:** a prompt alone does not run this loop in the background. The PM needs a deployed scheduler/worker/queue and approved connectors, permission controls, timeouts and durable state to operate without constant human prompting.

## 5. Status and evidence rules

`PROPOSED` → `READY` (inputs, owner, AC, dependencies) → `ACTIVE` (bounded real run) → `IN_REVIEW` (artifact exists) → `ACCEPTED` (independent evidence and approval) → `DONE` (merged/integrated and downstream compatibility accepted). Any state can become `BLOCKED`; `CANCELLED` needs reason, actor and audit.

A test failure counts as failed, even if a later rerun passes; retain both receipts. A code commit is not acceptance. A synthetic test is not production acceptance. A PM estimate is not a guaranteed delivery date.

## 6. Delivery estimation

Task estimates total **4555 preliminary engineer-hours** (Security 2274, Tenant 2281). Capacity, team size, code reuse, tooling contracts and critical path are unverified. The PM must not schedule a firm date without named worker capacity and discovery-calibrated estimates; recalculate ETA after 10–20 completed tasks per stream.

## 7. Automatable decisions

The PM may choose the next READY task based on dependency and skill; split oversized tasks; reprioritize within a signed release phase; open a scoped bug for test failures; retry a bounded idempotent job; escalate blocked APIs or lack of credentials; generate change proposals. It may not invent provider contracts, accept its own work, drop failing tests, expand scope/ceiling, or claim nonexistent release evidence.

## 8. Initial kickoff run order

1. Verify Project Manager API/schema, task/dependency/approval support and autonomous runner integration (`PLAT-008`).
2. Inspect or create separate Security/Tenant repositories using source identity and least-privilege configuration, **after** authorizing repo writes (`PLAT-006`).
3. Obtain security, data privacy, location, safety, payments and release policies for owner review (`PLAT-007`).
4. Admit existing Auth/SMS/QR/Invoices/payOS sandbox integrations independently (`PLAT-001` through `PLAT-005`); unsupported integration tasks remain blocked.
5. Start F0 features; no premature launch of F2/F3 field devices, external messages or money.
6. Record actual baseline CI, architecture decision records, test fixtures, first validated end-to-end mock and independent F0 review.

## 9. Daily status template

- Work accepted today, with source commits/test receipts.
- Ready vs active vs blocked tasks; WIP and aged blockers.
- Completion by *reviewed acceptance*, never by claimed percent of generated code.
- Critical-path movements, provisional schedule impact and changes needed.
- Risk/incident changes, cost consumed versus signed cap.
- Decisions in owner's approval queue with impact, options, safe default and deadline.
- Explicit statement of every unverified external integration and unreleased module.
