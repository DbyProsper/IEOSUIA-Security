# SEC-025 shift handover preview

DELL, 14 December 2026. Implemented and checked by Codex in the local Security interface chat. Independent reviewer unassigned. Live Project Manager state could not be read because the configured scoped helper was absent. No project status was changed.

## Requirement and evidence

[SEC-025 in the feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-025-shift-handover-and-briefing-acknowledgment) requires outgoing and incoming acknowledgment and transfer of open incidents and alerts without deletion. The original prerequisites are SEC-015 and SEC-024. This checkpoint covers part of SEC-025-WEB and the corresponding local API simulation.

| Requirement | Observed in the isolated DELL demo |
| --- | --- |
| Outgoing and incoming acknowledgment | Guard 01 acknowledged first. The pending state survived reload. The incoming list excluded Guard 01. Guard 02 confirmed the same items and note. Both timestamps were visible after reload. |
| Retain open items | INC-001, INC-002 and ALT-001 appeared in both reviews and the completed receipt. The two incidents remained unresolved. The browser snapshot retained the open alert. |
| Changes during handover | An incident status change required another outgoing review. The earlier receipt remained visible as superseded. This is a preview design choice. |

The existing browser snapshot and its operator note remain separate from the two acknowledgments. A briefing note travels with the server receipt. The demo uses simulated staff, one sample alert, and an in-memory server session. Restarting the preview clears server receipts.

## Checks and remaining work

On DELL, `node --test backend/scripts/operations-preview.test.mjs` passed 21 of 21 tests, including four SEC-025 cases. These cover record retention, invalid acknowledgments, retries, competing requests and changed items. Browser checks also confirmed the required review checkbox. No independent acceptance was performed.

The first checkpoint covered incidents and alerts. The next checkpoint adds occurrence book references.

## Site handovers and unresolved entries · 14 December 2026

The Digital Occurrence Book section of the [master brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md) calls for handovers to reference unresolved items. The preview uses an explicit “Carry into handover until resolved” choice so routine log entries stay out of the briefing. Staff can also flag an existing entry, record a resolution or reopen it by appending an attributed note. This choice and the second supervisor fixture are preview design decisions.

The site briefing includes that site's open incidents, alerts and flagged entries with their linked notes. Both staff members review the same content. A change during acknowledgment supersedes the pending receipt. A change after completion leaves the completed receipt intact and indicates that a new review is needed. Occurrence details stay out of the all-sites briefing and browser snapshots.

Codex implemented and tested this checkpoint locally in the DELL Security interface chat. The workspace script passed `node --check web/public/operations/workspace.js`. All 29 checks passed with `node --test backend/scripts/operations-preview.test.mjs`. The four additional cases cover site access, entry history, changes between acknowledgments, retries and resolution.

In an isolated browser session Guard 01 created OB-04-0001 at Westgate Logistics and acknowledged it alongside INC-001. Correction OB-04-0002 superseded the first review. Guard 01 and Supervisor 01 completed the updated handover and both acknowledgments survived reload. Resolution OB-04-0003 left that receipt intact. The next handover included INC-001 alone. The initial status was ambiguous after resolution. A browser recheck confirmed “New review needed” and the next handover completed. Guard 02 saw a separate Central Arcade book and Client 01 had no staff briefing controls.

The configured Project Manager helper remains unavailable. No independent reviewer has verified this checkpoint. Actual shift assignments, authenticated tenant and site isolation, durable MariaDB records and audit history, real alert integration, mobile and accessibility verification, outage recovery and original runtime acceptance remain outstanding. The preview uses selectable demo identities and in-memory records that reset on server restart.
