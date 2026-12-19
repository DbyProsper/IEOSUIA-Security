# SEC-024 digital occurrence book preview

## DELL checkpoint · 19 December 2026

Start with `node backend/scripts/occurrence-book-demo.mjs` and open [Occurrence book](http://127.0.0.1:53369/#occurrence-book). This separate synthetic preview includes the earlier attendance, patrol and escalation flows. Older preview ports keep the original single-shift fixture described below.

1. As Supervisor · A at Northbank Exchange, choose Previous shift. Append a correction to OB-01-0002. The original stays unchanged and the correction has a new sequence number and current-shift timestamp. Follow either reference to see the linked entry, including across filters.
2. Open the site handover and check both notes. Use View in book and record a resolution. The occurrence leaves the open list and its history stays in the book.
3. Choose Current shift, then Redacted export. Compare the table with Download CSV. Only supervisors can export in this preview. The server returns entry reference, period, UTC timestamp, author role, action and linked reference. It excludes free text and personal and site names. Site numbers remain in references. The on-screen book uses SAST.
4. Client · A can read the site book. Guard 11 · A needs an active demo handset, its matching browser key and a clock-in against the current published assignment. Open attendance, allow simulated GPS, clock in and use Open occurrence book. Clock-out or revocation blocks subsequent guard requests, including site briefings.

These access and export choices model the SEC-024 brief. Demo selectors are freely switchable. The two shift labels represent seeded examples and the active preview session. New entries are signed into the current session only. A restart clears changes. Production authentication, real shift rollover, durable MariaDB sequencing, audit and retention, native mobile validation, original runtime acceptance and independent review remain open.

Codex implemented and tested this checkpoint locally. All 393 tests passed with `node --test backend/scripts/*.test.mjs`, including six new tests for site and role boundaries, app proof and clock-out, device revocation, backdating and linked corrections, concurrent retries and clock rollback, and export redaction. Both changed browser scripts passed `node --check`. In the in-app browser, Supervisor · B corrected OB-04-0002, verified the current-shift export preview and triggered a CSV download. Both notes appeared in the site handover. Client · B had read-only access. Guard 31 · B was blocked before clock-in and saved OB-04-0005 at a 375 px viewport after clock-in. The entry survived reload. Northbank was left ready for testing. The live scoped Project Manager helper was unavailable on DELL. No tracker update or independent sign-off was recorded.

## Earlier single-shift checkpoint

DELL, 14 December 2026. Codex implemented and tested this local preview in the Security interface chat. No independent reviewer has signed off. The configured scoped Project Manager helper was absent on DELL. Live workflow status remains unverified and no tracker changes were made.

## Requirement and scope

[SEC-024 in the feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-024-digital-occurrence-book) requires chronological, attributable, append-only entries visible only to authorized site users. Its prerequisites are SEC-009 and SEC-013. This checkpoint demonstrates part of SEC-024-WEB and SEC-024-API in one simulated shift. Linked correction entries follow the handover contract proposal.

The demo assigns Guard 01 to Westgate Logistics and Guard 02 to Central Arcade. Supervisor 01 can switch between six sites. Client 01 has read-only access to Westgate. These fixture assignments and the reference format are preview choices. Anyone using the preview can choose a fixture. Sign and save records the selected name and server time without verifying identity or a digital signature.

## Checks on DELL

The operations preview suite passed 25 of 25 tests with `node --test backend/scripts/operations-preview.test.mjs`. The workspace script passed `node --check`. Four new tests cover attribution, linked corrections, wrong-site reads and writes, client write denial, exclusion from the general shift response, backdating, invalid submissions, edits, deletion, concurrent saves and duplicate retries.

In a separate browser test shift, Guard 01 created OB-04-0001 and Supervisor 01 appended OB-04-0002. The original remained intact and its link worked. Both entries survived reload. Client 01 saw both without write controls. Guard 02 and the supervisor's Central Arcade view showed an empty book. Blank input was blocked. The editor now discards its contents on close. Canceling a correction and opening a new form showed an empty draft. Subsequent saves and role changes also passed.

## Remaining work as of 14 December

The server stores entries in memory and clears them on restart. The preview does not establish authenticated tenant and site isolation, persistent MariaDB records, durable sequencing and audit history, or original runtime acceptance. Actual shift assignments, cross-shift filtering, export redaction, mobile coverage and independent review remain outstanding. [SEC-025](SEC_025_LOCAL_PREVIEW.md) now includes unresolved entries in site handovers. No occurrence text is copied into the general shift or browser snapshots.
