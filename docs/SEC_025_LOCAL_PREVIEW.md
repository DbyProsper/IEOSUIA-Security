# SEC-025 shift handover preview

## DELL checkpoint · 19 December 2026

Run `node backend/scripts/shift-handovers-demo.mjs` from the repository root and open [Shift handover](http://127.0.0.1:53370/#handover). This preview uses the published SEC-015 roster and the SEC-024 site journal. It replaces the all-sites snapshot on this page with a site-specific checklist. Earlier previews keep their existing screens.

1. Choose **Supervisor · A** at Northbank Exchange. Review each open item, choose **Relief supervisor · A**, add an optional note and confirm the review. Select **Acknowledge outgoing**.
2. Use **Switch to Relief supervisor · A**. Read the note, check each item independently, confirm the review and select **Acknowledge incoming**.
3. Expand **Handover history**. Check both names and times, the note and the saved checklist. The handover closes and the items stay open.
4. To test a replacement, start another handover as the supervisor, nominate the guard, acknowledge outgoing and expand **Replace incoming reviewer**. Provide a reason and switch to the replacement. Guards need a current clock-in and assigned demo handset to access site records.

### Behavior and checks

The server checks the site, assignment, checklist, version, named recipient and command ID. A guard or supervisor signs in their own name. The relief supervisor is a demo profile for incoming review only. A supervisor may record an unavailable guard without signing for them. A change to the open work or assignment requires a fresh review and keeps earlier receipts visible. A pending handover can have only one current recipient. Each reviewer must explicitly confirm active SOS items.

Codex implemented and tested this local preview on DELL. `node --test backend/scripts/*.test.mjs` passed 401 of 401 tests with zero skips, including eight new SEC-025 tests. Both modified browser modules passed `node --check`. The API checks included same-person refusal, replacement, unavailable guard, changed or concurrent submissions, retries, site isolation, clock-out, assignment expiry, corrected journal entries and active SOS and patrol escalations.

In the in-app browser at Westgate, a delay left both signatures pending. The outgoing note survived refresh. Replacing Guard 31 with the relief supervisor preserved the reason and original nomination in the closed four-item receipt. A later simulated SOS required a separate confirmation. Escalation superseded the pending five-item receipt. After both profiles reviewed the six-item list, all six items remained open, including SOS-001 and ALT-003. The client and off-duty guard could not read the briefing. Checked desktop and 375 px and 360 px mobile layouts, including the missing-reviewer hint.

This is an in-memory demonstration with one published assignment per demo site. Restarting clears the session and seeds the current shift. Real authentication, durable database and audit storage, native mobile acceptance and independent review remain pending. The scoped Project Manager helper was absent on DELL, so live workflow status remains unverified. No PM records changed.

## Earlier checkpoint · 14 December 2026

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
