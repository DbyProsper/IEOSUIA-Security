# IEOSUIA Security: original feature contracts

Project-only projection of the canonical machine-readable portfolio. Original feature acceptance is preserved verbatim. All are initial planning contracts, with no accepted feature or completed product functionality claimed.

## SEC-001: Organization registration and branch structure

Phase: F0; module: Platform; risk: high.

Actors: platform_admin, company_owner. Interfaces: web.

Acceptance: An org can create branches; every list and mutation is bounded by resolved org and branch scope

Prerequisites: None. Candidate API groups: organizations, branches.

## SEC-002: Identity federation and user mapping

Phase: F0; module: Platform; risk: critical.

Actors: company_owner, company_admin, guard. Interfaces: web, mobile, integration.

Acceptance: IEOSUIA Auth subject maps to exactly one authorized local identity per issuer; deactivation blocks new requests

Prerequisites: SEC-001. Candidate API groups: auth, identities.

## SEC-003: RBAC and site-scoped permission engine

Phase: F0; module: Platform; risk: critical.

Actors: company_owner, company_admin, supervisor, guard, client. Interfaces: web, mobile.

Acceptance: Role and site scope are checked server-side for every read/write; forged site IDs are denied

Prerequisites: SEC-001, SEC-002. Candidate API groups: roles, permissions.

## SEC-004: Audit trail and evidence retention

Phase: F0; module: Platform; risk: critical.

Actors: auditor, company_admin. Interfaces: web.

Acceptance: Every privileged change emits immutable attributable audit evidence; unauthorized export and purge are denied

Prerequisites: SEC-003. Candidate API groups: audit, retention.

## SEC-005: Tenant settings and feature flags

Phase: F0; module: Platform; risk: high.

Actors: company_owner, company_admin. Interfaces: web.

Acceptance: Company settings apply only to that company; unsafe features default disabled and changes are auditable

Prerequisites: SEC-003. Candidate API groups: settings, flags.

## SEC-006: Background jobs and notification outbox

Phase: F0; module: Platform; risk: high.

Actors: company_admin, operator. Interfaces: web, integration.

Acceptance: Each scheduled message is idempotent, retryable, dead-lettered and traceable by company

Prerequisites: SEC-003, SEC-004. Candidate API groups: jobs, outbox.

## SEC-007: Security customers and contact relationships

Phase: F1; module: Commercial; risk: medium.

Actors: company_admin, account_manager. Interfaces: web.

Acceptance: Company A customers are invisible to Company B; contacts have explicit communication consent state

Prerequisites: SEC-003. Candidate API groups: customers, contacts.

## SEC-008: Service contracts and SLA terms

Phase: F1; module: Commercial; risk: high.

Actors: company_admin, account_manager, client. Interfaces: web.

Acceptance: Effective-dated service contracts govern sites and SLAs; past contract versions remain reconstructible

Prerequisites: SEC-007. Candidate API groups: contracts, slas.

## SEC-009: Sites, buildings and guard posts

Phase: F1; module: Operations; risk: high.

Actors: company_admin, operations_manager. Interfaces: web.

Acceptance: Every post belongs to an authorized site and site changes cannot orphan active assignments

Prerequisites: SEC-007. Candidate API groups: sites, posts.

## SEC-010: Geofences and authorized location zones

Phase: F1; module: Operations; risk: high.

Actors: operations_manager, supervisor. Interfaces: web, mobile.

Acceptance: Geo coordinates and radius are validated; location outside zone is flagged, not silently accepted

Prerequisites: SEC-009. Candidate API groups: zones, geofences.

## SEC-011: Guard staff profiles and employment state

Phase: F1; module: Workforce; risk: high.

Actors: hr, company_admin. Interfaces: web.

Acceptance: Each guard has one local staff identity per company; terminated guards lose new shift/device authorization

Prerequisites: SEC-003. Candidate API groups: guards, staff.

## SEC-012: Licences, training and document expiries

Phase: F1; module: Workforce; risk: high.

Actors: hr, supervisor. Interfaces: web, mobile.

Acceptance: Expiry alerts run on effective dates and expired required credentials block assignment under company policy

Prerequisites: SEC-011, SEC-006. Candidate API groups: credentials, training.

## SEC-013: Device enrollment and revocation

Phase: F1; module: Workforce; risk: critical.

Actors: guard, supervisor, company_admin. Interfaces: web, mobile.

Acceptance: Revoked device cannot upload new protected field events; all enrollments have owner and expiry

Prerequisites: SEC-002, SEC-003. Candidate API groups: devices.

## SEC-014: Post staffing requirements and roster templates

Phase: F2; module: Workforce; risk: high.

Actors: operations_manager, supervisor. Interfaces: web.

Acceptance: Coverage requirements specify post, skill, date and minimum guards; infeasible plans surface shortages

Prerequisites: SEC-009, SEC-011. Candidate API groups: requirements, roster-templates.

## SEC-015: Shift scheduling and conflict detection

Phase: F2; module: Workforce; risk: high.

Actors: operations_manager, supervisor. Interfaces: web, mobile.

Acceptance: Overlapping guard shifts and double-booked posts are refused or explicitly approved with audit

Prerequisites: SEC-014. Candidate API groups: shifts.

## SEC-016: Shift swaps and replacement approvals

Phase: F2; module: Workforce; risk: high.

Actors: guard, supervisor, operations_manager. Interfaces: web, mobile.

Acceptance: Swap moves one assignment atomically after authorized approval; no uncovered post appears silently

Prerequisites: SEC-015. Candidate API groups: shift-swaps, replacements.

## SEC-017: Clock-in and clock-out with GPS evidence

Phase: F2; module: Workforce; risk: critical.

Actors: guard, supervisor. Interfaces: web, mobile.

Acceptance: Clock events require enrolled device, assigned shift and time; spoof/out-of-zone evidence is flagged

Prerequisites: SEC-010, SEC-013, SEC-015. Candidate API groups: attendance.

## SEC-018: Attendance exception review and corrections

Phase: F2; module: Workforce; risk: high.

Actors: supervisor, hr. Interfaces: web, mobile.

Acceptance: Corrections append reason and before/after audit records; raw clock event is preserved

Prerequisites: SEC-017. Candidate API groups: attendance-exceptions.

## SEC-019: Timesheets and payroll export handoff

Phase: F2; module: Workforce; risk: high.

Actors: hr, finance. Interfaces: web, integration.

Acceptance: Approved timesheet totals reconcile to source shifts and attendance; export never runs payroll itself

Prerequisites: SEC-018. Candidate API groups: timesheets, payroll-exports.

## SEC-020: Patrol routes and checkpoint setup

Phase: F2; module: Patrols; risk: high.

Actors: operations_manager, supervisor. Interfaces: web.

Acceptance: Ordered checkpoints belong to one site and routes preserve effective versions when changed

Prerequisites: SEC-009. Candidate API groups: patrol-routes, checkpoints.

## SEC-021: QR and NFC checkpoint verification

Phase: F2; module: Patrols; risk: high.

Actors: guard, supervisor. Interfaces: mobile, integration.

Acceptance: Accepted scan binds device, guard, shift, checkpoint and time; replay/out-of-site is detected

Prerequisites: SEC-020, SEC-013, SEC-017. Candidate API groups: checkpoint-scans.

## SEC-022: Patrol execution and progress tracking

Phase: F2; module: Patrols; risk: high.

Actors: guard, supervisor. Interfaces: web, mobile.

Acceptance: Patrol can start, record checkpoints and finish; missed checkpoints remain visible

Prerequisites: SEC-020, SEC-021. Candidate API groups: patrol-runs.

## SEC-023: Missed patrol and late patrol escalation

Phase: F2; module: Patrols; risk: critical.

Actors: operator, supervisor. Interfaces: web, mobile.

Acceptance: Missed SLA escalations trigger at defined thresholds with dedupe and acknowledged handover

Prerequisites: SEC-022, SEC-006. Candidate API groups: patrol-alerts.

## SEC-024: Digital occurrence book

Phase: F2; module: Operations; risk: high.

Actors: guard, supervisor, client. Interfaces: web, mobile.

Acceptance: Chronological OB entries are attributable, append-only and visible only to authorized site users

Prerequisites: SEC-009, SEC-013. Candidate API groups: occurrence-book.

## SEC-025: Shift handover and briefing acknowledgment

Phase: F2; module: Operations; risk: medium.

Actors: guard, supervisor. Interfaces: web, mobile.

Acceptance: Outgoing and incoming actors acknowledge a handover; open incidents and alerts transfer without deletion

Prerequisites: SEC-015, SEC-024. Candidate API groups: handovers.

## SEC-026: Incident reporting and categorization

Phase: F3; module: Incidents; risk: critical.

Actors: guard, supervisor, operator. Interfaces: web, mobile.

Acceptance: Incident lifecycle preserves timestamps, severity, actors and assignment; forbidden transitions fail

Prerequisites: SEC-009, SEC-003. Candidate API groups: incidents.

## SEC-027: Media and evidence custody

Phase: F3; module: Incidents; risk: critical.

Actors: guard, supervisor, auditor. Interfaces: web, mobile.

Acceptance: Attachments are malware checked, access-scoped and content-hashed with immutable custody history

Prerequisites: SEC-026, SEC-004. Candidate API groups: incident-evidence.

## SEC-028: Incident investigations and action tracking

Phase: F3; module: Incidents; risk: high.

Actors: supervisor, operations_manager. Interfaces: web, mobile.

Acceptance: Follow-up actions have owner, due date and closure evidence; reopening is audited

Prerequisites: SEC-026. Candidate API groups: investigations, actions.

## SEC-029: Panic SOS and escalation policy

Phase: F3; module: Emergency; risk: critical.

Actors: guard, operator, supervisor. Interfaces: web, mobile.

Acceptance: SOS is durably received, deduplicated, acknowledged and escalated; lost connectivity has disclosed fallback

Prerequisites: SEC-013, SEC-006. Candidate API groups: sos, emergency-policies.

## SEC-030: Live alert queue and acknowledgments

Phase: F3; module: Control room; risk: critical.

Actors: operator, supervisor. Interfaces: web.

Acceptance: Multiple operators cannot silently close the same alert; ack/reassignment audit is atomic

Prerequisites: SEC-023, SEC-026, SEC-029. Candidate API groups: alerts.

## SEC-031: Response dispatch and responder status

Phase: F3; module: Control room; risk: critical.

Actors: operator, responder, supervisor. Interfaces: web, mobile.

Acceptance: Dispatch assigns authorized responders and records enroute, arrived, resolved with durable timestamps

Prerequisites: SEC-030. Candidate API groups: dispatches, responses.

## SEC-032: Operational messaging and radio log

Phase: F3; module: Control room; risk: high.

Actors: operator, guard, supervisor. Interfaces: web, mobile.

Acceptance: Operational messages and radio log entries respect site access, delivery states and audit

Prerequisites: SEC-003, SEC-009. Candidate API groups: messages, radio-logs.

## SEC-033: Real-time command-centre event stream

Phase: F3; module: Control room; risk: high.

Actors: operator, operations_manager. Interfaces: web.

Acceptance: Company-scoped event stream resumes after disconnect without cross-org leakage or false completion

Prerequisites: SEC-030, SEC-004. Candidate API groups: events, stream.

## SEC-034: Supervisor site inspections

Phase: F3; module: Operations; risk: medium.

Actors: supervisor, operations_manager. Interfaces: web, mobile.

Acceptance: Inspection checklist, evidence, scores and remediation are persisted with correct site scope

Prerequisites: SEC-009, SEC-011. Candidate API groups: inspections.

## SEC-035: Visitor and contractor site access log

Phase: F3; module: Access; risk: high.

Actors: guard, supervisor. Interfaces: web, mobile.

Acceptance: Visitor check-in/out logs limited identity fields, entry reason and authorizing post

Prerequisites: SEC-009, SEC-003. Candidate API groups: visitors, access-events.

## SEC-036: Equipment custody, issue and return

Phase: F4; module: Assets; risk: high.

Actors: logistics, guard, supervisor. Interfaces: web, mobile.

Acceptance: Asset assignment cannot overlap; loss/damage and return require dated trace

Prerequisites: SEC-011, SEC-009. Candidate API groups: equipment, custody.

## SEC-037: Vehicle register and maintenance

Phase: F4; module: Fleet; risk: medium.

Actors: fleet_officer, operations_manager. Interfaces: web, mobile.

Acceptance: Fleet status, inspection and service due dates are visible with authorized branch scope

Prerequisites: SEC-001. Candidate API groups: vehicles, maintenance.

## SEC-038: Vehicle trips and telematics adapter

Phase: F4; module: Fleet; risk: high.

Actors: fleet_officer, operator. Interfaces: web, integration.

Acceptance: External telematics data is source-attributed, deduped and not falsely reported as live if stale

Prerequisites: SEC-037, SEC-009. Candidate API groups: trips, telematics.

## SEC-039: Leave and availability management

Phase: F4; module: Workforce; risk: medium.

Actors: guard, hr, operations_manager. Interfaces: web, mobile.

Acceptance: Approved leave conflicts with shifts and does not silently remove coverage

Prerequisites: SEC-015. Candidate API groups: leave.

## SEC-040: Client portal and SLA views

Phase: F4; module: Clients; risk: high.

Actors: client, account_manager. Interfaces: web.

Acceptance: Client sees only contracted sites, approved events and allowed SLA evidence

Prerequisites: SEC-008, SEC-024, SEC-026. Candidate API groups: client-portal, client-reports.

## SEC-041: Coverage, patrol, attendance and incident analytics

Phase: F4; module: Reporting; risk: high.

Actors: operations_manager, company_owner, client. Interfaces: web.

Acceptance: Report totals reconcile to authoritative rows and filters never expose another company/site

Prerequisites: SEC-015, SEC-022, SEC-026. Candidate API groups: reports, dashboards.

## SEC-042: IEOSUIA SMS and push dispatch

Phase: F4; module: Integration; risk: medium.

Actors: company_admin, operator. Interfaces: web, mobile, integration.

Acceptance: Messaging requires supported provider contract, template approval, consent and retry/dedupe evidence

Prerequisites: SEC-006. Candidate API groups: notifications.

## SEC-043: IEOSUIA QR integration adapter

Phase: F4; module: Integration; risk: medium.

Actors: company_admin, guard. Interfaces: web, mobile, integration.

Acceptance: QR verification uses supported API/contract and rejects unknown/revoked credentials

Prerequisites: SEC-021. Candidate API groups: qr-adapter.

## SEC-044: IEOSUIA Invoices and Accounting adapter

Phase: F4; module: Integration; risk: high.

Actors: finance, company_owner. Interfaces: web, integration.

Acceptance: Only approved contract charges produce idempotent invoice requests; system never writes finance DB directly

Prerequisites: SEC-008. Candidate API groups: billing-integration.

## SEC-045: payOS platform subscription interface

Phase: F4; module: Integration; risk: high.

Actors: company_owner, platform_admin. Interfaces: web, integration.

Acceptance: Subscription status is sourced from authoritative payOS callbacks, not browser payment success

Prerequisites: SEC-001. Candidate API groups: subscriptions.

## SEC-046: Maps and geocoding provider adapter

Phase: F4; module: Integration; risk: medium.

Actors: operator, supervisor. Interfaces: web, mobile, integration.

Acceptance: Location rendering exposes provider and freshness; outages degrade safely without making GPS data up

Prerequisites: SEC-010. Candidate API groups: maps.

## SEC-047: Offline guard event queue and conflict resolution

Phase: F5; module: Mobile; risk: critical.

Actors: guard, supervisor. Interfaces: mobile.

Acceptance: Offline events retain original IDs, sequence and source timestamps; reconnect replays safely with visible conflicts

Prerequisites: SEC-013, SEC-017, SEC-021, SEC-026. Candidate API groups: offline-sync.

## SEC-048: Location consent, retention and lawful access policy

Phase: F5; module: Privacy; risk: critical.

Actors: company_admin, guard, auditor. Interfaces: web, mobile.

Acceptance: Tracking follows authorized duty policy with visible notices, retention limits and access audit

Prerequisites: SEC-010, SEC-004. Candidate API groups: privacy, location-policy.

## SEC-049: Incident and patrol SLA automation

Phase: F5; module: Operations; risk: high.

Actors: operations_manager, operator. Interfaces: web.

Acceptance: Every rule has version, trigger, dedupe, owner, override policy and dry-run evidence

Prerequisites: SEC-023, SEC-026. Candidate API groups: automation-rules.

## SEC-050: Security, performance and disaster recovery readiness

Phase: F5; module: Quality; risk: critical.

Actors: engineering, security_reviewer, operations. Interfaces: web, mobile.

Acceptance: Synthetic cross-tenant, load, restore and failover tests meet signed release criteria before activation

Prerequisites: SEC-041, SEC-047. Candidate API groups: readiness.
