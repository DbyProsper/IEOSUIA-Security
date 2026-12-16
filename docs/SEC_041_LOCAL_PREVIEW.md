# SEC-041 · Operational analytics

Local web checkpoint on DELL, 16 December 2026. Implemented and tested by Codex. Independent review and formal acceptance are pending. The scoped Project Manager helper was unavailable on DELL. The 11 December snapshot lists SEC-041-WEB as PROPOSED v1. Live state remains unverified and no PM records changed.

[SEC-041](PROJECT_FEATURE_INVENTORY.md#sec-041-coverage-patrol-attendance-and-incident-analytics) is F4 Reporting, high risk. SEC-015, SEC-022 and SEC-026 remain prerequisites for acceptance.

> Report totals reconcile to authoritative rows and filters never expose another company/site

## Walkthrough

Run `node backend/scripts/analytics-demo.mjs` from the repository root when ports 53335 and 53336 are free. This starts separate loopback previews with synthetic records. The original operations and client launchers also serve their respective report screens when restarted.

1. Open [Operational analytics](http://127.0.0.1:53335/#analytics) as Operations manager · North. For 7–13 December, expect 27 of 28 shifts covered, 54 of 56 patrols completed, 25 of 27 assigned shifts attended and four incidents including internal drafts. Northbank and Alder contribute 14 days across the two sites. Only Northbank contributes to the previous week.
2. Choose a measure, expand **Daily values** and page through **Source records**. Switch to **Previous period**. Northbank alone has a Wednesday night gap on 9 December. Select **Export CSV** for all permitted measures and both periods, across every page.
3. Change to Company owner · B. Only Westgate Logistics is offered. Try a date range longer than 31 days, then an empty October week. Generate a report after editing dates.
4. Open the [client portal](http://127.0.0.1:53336/). Expand **Compare weekly performance** below Approved activity. Client A at Northbank sees one approved incident and no attendance. At Alder the comparison has only coverage and patrols, no CSV and no earlier publication. Missing periods display a dash. Client B has Westgate only.

## Scope and assumptions

- The preview uses two historical weeks from the SEC-040 example. Operations reads a separate in-memory archive with extra simulated check-ins and internal incidents. Edits to the current operations desk do not update that archive. Readers can switch demo identities via a selector. This provides no authentication. The reporting role filters apply only to these reporting routes. The dedicated client server never serves the operations desk.
- The reporting window covers 1–31 inclusive SAST service dates and the immediately preceding interval of equal length. Coverage counts assigned shifts over scheduled slots. Attendance counts simulated check-ins over assignments. Patrols use completed runs over planned runs. Incident rows count once each. A register row worth zero per available date distinguishes a quiet day from missing data. Percentages use the combined numerator and denominator.
- GET `/api/preview/analytics` reads site, from and to for the demo actor. Clients must select a specific contracted site and published week. The server checks permissions and rolls up the latest revisions, excluding reversals. It compares each daily sum with direct counts before returning the report. The `/rows` and `/export` suffixes require the same filters and snapshot. Page cursors bind to that snapshot, measure and period. Changed rows require regeneration.
- CSV limits of 2,000 rows and 512 KiB and pages of eight are local preview choices. The browser checks the returned SHA-256 and discards stale responses after selection changes. No external reporting service or real data is involved.
- Remaining work includes authenticated roles, authoritative database sources and reconciliation, transactional correction and reversal checks under concurrent writes, durable audited export handling and independent review. The synthetic checks cannot establish production isolation or scale.

## Verification

Codex ran all nine cases in `backend/scripts/analytics-preview.test.mjs` and twice ran the complete backend scripts suite on DELL. All 142 passed both times. Seven changed runtime scripts passed syntax checks. Tests cover 100,000 synthetic source rows, date and scope boundaries, forged and stale cursors, corrections and reversals between reads, CSV integrity and caps, restricted clients and loss of access during export.

Browser checks included 1440, 820 and 360 px layouts, keyboard activation, pagination, daily values, missing and invalid periods, role changes, approved downloads and restricted clients. The first phone chart required horizontal scrolling. After adjusting bar spacing, a full week fit at 360 px. The phone table now stacks the site under the date. A separate fixture delayed an export by 2.5 seconds. After switching from Client A to B during the request, only Westgate remained and the browser observed no download within 4.2 seconds. Normal downloads succeeded on both previews. Physical devices, explicit 200% zoom and offline recovery remain unchecked.
