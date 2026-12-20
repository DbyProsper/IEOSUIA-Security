# SEC-040 client portal and SLA views

## Site evidence checkpoint · 20 December 2026

Open the [DELL client portal](http://127.0.0.1:53385/). Run `node backend/scripts/site-client-demo.mjs` from the repository root when the port is free. This read-only, in-memory example uses fictional historical weeks. The profile selector simulates different users and provides no authentication.

The [SEC-040 requirement](PROJECT_FEATURE_INVENTORY.md#sec-040-client-portal-and-sla-views) remains

> Client sees only contracted sites, approved events and allowed SLA evidence

### Try the report

1. Start as **Client A** at Northbank Exchange for **7 Dec – 13 Dec 2026**. Open **View evidence** under **Shift coverage**. Wednesday night has the gap that leaves 13 of 14 shifts covered. Under **Patrol completion**, Friday has one missed patrol. The week still meets its 95% target with 27 of 28 completed.
2. Under **Longest acknowledgement**, open the evidence and follow **Open approved incident**. IR-101 took seven minutes against a five-minute limit. Check the redacted summary, closure time and approved file option. Press Escape to return to the incident link, then Escape to return to the SLA card.
3. In **Approved activity**, filter by **Occurrence book**. Open OB-01-0001. The client gets an approved key-check summary. The private text, author and other entries stay out of the portal.
4. Switch to **30 Nov – 6 Dec 2026**. The earlier SLA allows ten minutes, so the seven-minute acknowledgement meets its target. Switch back to December and choose **Account manager · A**. Only Alder Business Park is listed, with shift and patrol evidence. The earlier Alder week has no publication.
5. Compare **Client B** at Westgate Logistics. Select **Expired contract** for an empty site list. Invited, revoked and suspended profiles clear the report and show an access message.

### How this preview works

- The dedicated client origin serves client assets and scoped reads only. GET `/api/preview/client-reports/1/2026-12-07/sla/coverage` with `X-Demo-Actor: client-a` returns the historical SLA version, applicable dates, result and permitted daily fields. The other measures use `patrols` and `minutes`. The service rechecks access after any simulated delay. A denied read returns HTTP 403 with `ACCESS_UNAVAILABLE` and a request ID.
- SEC-008 supplies the effective-date rules. One approved release, seven distinct service days and a single effective SLA are required. Ambiguous or invalid weeks are withheld. Published shift totals, patrol totals, approval decisions and acknowledgement times are fixtures. Triage time does not determine acknowledgement time.
- The launcher uses the SEC-024 site book and SEC-026 incident workflow to create isolated historical examples. The demo requires an explicit approved public summary, a matching source and a relevant contract grant. It suppresses corrected book entries and changed or unwitnessed incident versions. These are conservative preview rules. It does not read another running preview or provide a publication administration workflow.
- Portal roles and approvals remain simulated. Production authentication, durable MariaDB readback, audited private media delivery, deployment, independent review and formal acceptance remain open.

### Checkpoint verification

Codex implemented and tested this preview locally on DELL. `node --test backend/scripts/*.test.mjs` passed all 485 tests with zero failures or skips. Seven new cases cover historical reconciliation, occurrence corrections, closure and attachment gating, client and contract restrictions, field permissions, malformed weeks and delayed access changes. All four changed JavaScript modules passed `node --check`.

The in-app browser checks covered 1440, 820 and 360 px layouts, Enter and Escape focus behavior, approved detail views, earlier targets, manager restrictions and inactive profiles. A separate instance delayed Northbank acknowledgement evidence by four seconds. Switching to Client B kept only Westgate visible after the delay. On the first phone check the close button wrapped below the heading. The revised layout kept it beside the heading on retest. Physical devices and production authentication were outside this check.

The configured scoped PM helper was missing on DELL. The 11 December snapshot lists SEC-040-WEB as PROPOSED v1. Current PM status is unverified and no PM records changed.

## Earlier standalone preview · 16 December 2026

DELL, 16 December 2026. Codex implemented and tested this synthetic web preview. Independent review is pending. The scoped Project Manager helper was unavailable on DELL. The 11 December snapshot records SEC-040-WEB as PROPOSED v1. Live state remains unverified and no PM records changed.

[SEC-040](PROJECT_FEATURE_INVENTORY.md#sec-040-client-portal-and-sla-views) belongs to F4 Clients, high risk. The developer brief covers contracted site summaries, redacted incidents, approved reports and files, service levels and support. SEC-008, SEC-024 and SEC-026 remain prerequisites for original acceptance.

> Client sees only contracted sites, approved events and allowed SLA evidence

## Local test

Run `node backend/scripts/client-portal-preview.mjs` from the repository root when port 53334 is free. Open the [client portal](http://127.0.0.1:53334/). The dedicated loopback preview serves only portal assets and client reads. It never serves the operations workspace or its full data.

1. Start with Client A, Northbank Exchange, 7–13 December. Compare 13 of 14 shifts with the Wednesday night gap. The 7-minute acknowledgement misses the 5-minute target. Open IR-101, inspect the redacted update and download its approved text file. Escape returns to the incident. Download report exports the full approved site week. The activity filter only changes the on-screen list.
2. Select 30 November–6 December. SLA v1 allows 10 minutes and requires 90% shift coverage, so both results meet their historical targets.
3. Select Alder Business Park. The earlier week has no publication. The later week has shift and patrol results without incident, file or export access. Account manager A is scoped to Alder only.
4. Client B has Westgate Logistics only. Expired contract has no active sites. Suspended user clears the previous report and displays an access message.

## Scope and assumptions

- Two fixed sample weeks, illustrative targets and demo user links. The profile selector sets a simulated actor header. Anyone with access to the demo can switch profiles. Use fictional data only. Support addresses are placeholders.
- GET `/api/preview/client-portal` lists eligible sites. GET `/api/preview/client-reports/1/2026-12-07` returns the site week. Its `/export`, `/events/IR-101` and `/events/IR-101/files/F-1` reads repeat scope and publication checks. Requests use `X-Demo-Actor: client-a`. Files are generated text. No raw media, guard locations or HR data are published.
- Contracts use inclusive SAST dates. A report requires current access and a complete week under one effective SLA version. Weeks spanning an amendment are withheld until split-period rules are approved. The acknowledgement measure uses the longest published incident acknowledgement. Shifts and patrols use the approved weekly totals. Targets come from the applicable version.
- Authenticated sessions, authoritative contract and event integrations, durable MariaDB readback, audited private file delivery, approved commercial rules and independent review remain open. A user-selected demo profile provides no identity assurance.

## Test record

Codex ran `node --test backend/scripts/client-portal-preview.test.mjs` as part of the complete backend scripts suite. All 133 tests passed twice, including nine SEC-040 cases. The cases include cross-client and same-company restrictions, revoked or suspended access, expiry, historical terms, attachment approval, delayed reads and safe failures. All three JavaScript files passed syntax checks.

Rendered checks covered 1440, 820 and 360 px browser widths, both download types, restricted and empty states, activity filtering, Enter and Escape. The first download dropped keyboard focus. After the fix, focus stayed on the file button and Escape returned to the trigger. A separate local fixture delayed Alder by 2.5 seconds. Switching to Client B while it loaded left only Westgate visible after the delay. Physical devices, explicit 200% zoom and offline recovery remain unchecked.
