# Architecture and data contracts

## Architecture decisions

| Item | Security OS | Tenant Management OS |
|---|---|---|
| Initial backend | NestJS / TypeScript | Laravel / PHP |
| Initial database | MariaDB, **not PostgreSQL** | MariaDB, **not PostgreSQL** |
| Web frontend | React + TypeScript / Vite | React + TypeScript / Vite |
| Field apps | Flutter / Dart | Flutter / Dart |
| Backend shape | Modular monolith; API, worker, WebSocket entry points | Modular monolith; API, queue worker, optional Reverb |
| APIs | Scoped REST/JSON; WebSocket event channel | Scoped REST/JSON; optionally Reverb push |
| State/queue | MariaDB authoritative, Redis cache/job queue | MariaDB authoritative, Laravel queues/Redis |
| Auth | IEOSUIA OIDC, local company/site roles after verified claims | IEOSUIA OIDC, local property/unit/lease permissions |
| Future PG | Separate owner-authorized portability/migration programme | Separate owner-authorized portability/migration programme |

**Rule:** one primary backend language per product. Do not introduce Go, Python or an extra Node/PHP service merely because it is possible; demand a measured, independently accepted need. Do not use PostgreSQL in the current implementation.

## Security OS modules / entity boundaries

- **Platform / identity:** `organizations`, `branches`, `users`, `memberships`, `roles`, `role_grants`, `devices`, `sessions`, `audit_log`, `feature_flags`, `outbox`.
- **Commercial / site:** `service_customers`, `contacts`, `contracts`, `service_levels`, `sites`, `posts`, `geo_zones`.
- **Workforce:** `guards`, `guard_credentials`, `training_records`, `shift_templates`, `shifts`, `assignments`, `attendance_events`, `attendance_corrections`, `leave_requests`, `timesheets`.
- **Patrols:** `patrol_routes`, `route_versions`, `checkpoints`, `patrol_runs`, `checkpoint_events`, `missed_patrol_alerts`.
- **Response:** `occurrence_entries`, `shift_handovers`, `incidents`, `incident_evidence`, `incident_actions`, `sos_events`, `alerts`, `dispatches`, `responses`, `operator_messages`.
- **Assets/clients:** `vehicles`, `vehicle_trips`, `equipment`, `equipment_custody`, `visitor_events`, `inspections`, `client_scoped_reports`.
- **Integration:** `external_id_mappings`, `notification_attempts`, `provider_webhook_inbox`, `idempotency_keys`, `integration_health`.

## Tenant Management OS modules / entity boundaries

- **Platform / identity:** `management_companies`, `portfolios`, `users`, `memberships`, `property_grants`, `audit_log`, `feature_flags`, `outbox`.
- **Property:** `properties`, `buildings`, `blocks`, `floors`, `units`, `rooms`, `ownership_interests`, `manager_mandates`, `parking_bays`.
- **Parties/leases:** `prospects`, `applications`, `households`, `residents`, `leases`, `lease_parties`, `lease_versions`, `move_ins`, `lease_notices`, `inspections`.
- **Money:** `charge_schedules`, `charges`, `adjustments`, `invoice_mappings`, `payment_event_inbox`, `receipts`, `allocations`, `deposit_liabilities`, `expenses`, `owner_statements`.
- **Maintenance:** `maintenance_requests`, `contractors`, `quotes`, `work_orders`, `job_updates`, `completion_evidence`, `approvals`.
- **Community:** `visitor_invites`, `access_credentials`, `gate_events`, `vehicles`, `parking_allocations`, `amenities`, `bookings`, `complaints`, `notices`.
- **Utilities / integration:** `meters`, `readings`, `tariffs`, `utility_charges`, `external_id_mappings`, `notification_attempts`, `integration_health`.

All table names above are **design candidates**, not an existing schema. Exact DDL and migration approach belong to each DATA task. Use integer minor units or exact decimal storage for money (no floating-point money). Prefer UTC timestamps plus IANA timezone, effective date, and actor/source event time where applicable.

## Shared multi-tenant and request contract

- Every owned business record carries `organization_id` (or management company id), with additional branch/site/property/unit scope where applicable.
- Authenticates centrally; authorization remains local and **must** re-resolve effective actor rights for each sensitive operation.
- Foreign organization/site/property/resource IDs must not disclose other-party records through pagination, export, websockets or file URLs.
- Use optimistic concurrency (`version` / ETag), transaction boundaries, foreign keys and unique constraints for money, shifts, inventory, access and check-in.
- Every mutation carries request/correlation id, actor, accepted time and an audit/outbox trail where required.
- Deduplicate provider webhooks and field event uploads by stable source/event id; financial and safety commands require explicit idempotency/recovery semantics.
- Store files in private object storage using limited TTL access, checksums, malware validation and custody metadata. Never expose unscoped bucket URLs.
- Consumers receive server-published versioned events; do not equate websocket delivery to committed state or exactly-once delivery.
- Cache is never the sole authority for finance, credentials, access events, SOS incidents or permission revocation.
- Redis is optional for initial development, but durable command/event state remains in MariaDB.

## API conventions — proposals, not existing services

- Prefix: Security OS `/api/v1/security/...`, Tenant OS `/api/v1/property-management/...`.
- Versioned OpenAPI contracts; paging, filter whitelists, scoped reads and explicit 4xx outcome bodies.
- Example success envelope `{ "data": {}, "meta": { "request_id": "...", "version": 4 } }`.
- Example error envelope `{ "error": { "code": "PERMISSION_DENIED", "message": "Not permitted" }, "meta": { "request_id": "..." } }`.
- For safe replay, request header `Idempotency-Key` plus server-bound actor/company/operation/fingerprint; repeated identical commands must return consistent outcome; differing fingerprint refuses.
- Background source/webhook events need signed/authenticated producer identity and sequence/version, replay protection and durable retry/dead-letter state.
- `import/api_catalog.csv` expands candidate resource groups into read/create/detail/update methods, but **must be reconciled for duplicate names, write suitability and exact states** before adoption. Do not auto-create these paths in code without domain review.

## Critical workflow acceptance paths

### Security OS
1. Onboard company → branch → service customer → site → post → guard.
2. Register guard device → assign shift → clock in with evidence → patrol route → QR/NFC checkpoint → OB handover → shift close; corrections never delete original evidence.
3. Trigger SOS → durable event → ack SLA → dispatch → responder arrival → resolution → client report; outage/fallback explicitly tested.
4. Attempt cross-site/cross-company guard/visitor/location access → deny at API and DB readback.
5. Offline patrol replay / duplicate scans → preserve original event, quarantine conflicts, no false compliance.

### Tenant Management OS
1. Register company → property → unit → parties → lease → move-in → active occupancy without overlap.
2. Generate monthly rent once → issue via approved IEOSUIA invoice API → authoritative payment event → allocate exactly once → aging/statement tie-out.
3. Resident maintenance request → approved quote → contractor assignment → completion evidence → inspection and closure.
4. Resident invitation → signed bounded QR pass → gate scan → checked-in event → refuse replay/revoked pass; offline limit explicit.
5. Terminate lease → move-out inspection → deposit accounting/reconciliation → vacant unit and owner reporting.

## External API admission

Before implementation, obtain exact supported endpoint documentation, sandbox keys and contractual boundaries for **IEOSUIA Auth, SMS, QR, Invoices/Accounting and optionally payOS**. An adapter may be developed against an explicit mock contract, but its status remains `BLOCKED_EXTERNAL` until tested against real approved sandbox APIs. No app may write another product's private database.

## Engineering verification

- Separate company fixtures A/B and real attacker roles for every feature.
- MariaDB integration tests, not SQLite-only substitutes for concurrency/constraint acceptance.
- Playwright for authenticated web and responsive flows; Flutter integration tests on supported Android/iOS test profiles.
- Chaos/negative cases for alerts, outages, overdraw, expired access, report exports, callback duplication, lost response and DB rollback.
- CI checks lint, typecheck, migration, tests, secret scan, dependency alerts, API diff and independent review before stage acceptance.
- Recovery drill and operational owner sign-off before first real tenant activation.
