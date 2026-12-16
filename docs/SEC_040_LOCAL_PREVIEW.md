# SEC-040 client portal and SLA views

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
