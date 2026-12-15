# SEC-027 media and evidence custody preview

DELL, 14 December 2026. Codex implemented and tested this checkpoint in the DELL Security interface chat. The configured scoped Project Manager helper was unavailable. No live workflow status, dispatch, PM change or independent review is recorded here.

## Requirements and boundaries

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-027-media-and-evidence-custody) and [master developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-027--media-and-evidence-custody) identify SEC-026 and SEC-004 as predecessors. The original acceptance criterion remains open.

> Attachments are malware checked, access-scoped and content-hashed with immutable custody history

This local preview covers part of SEC-027-WEB and exercises a synthetic case API. Open **View evidence** from an incident or its case page. Use the local demo accounts only. The following permissions are preview decisions pending approval of the real access rules.

| Demo user | Add generated sample | Preview accepted sample | Download accepted sample |
| --- | --- | --- | --- |
| Guard assigned to site | Yes | Yes | No |
| Supervisor | Yes | Yes | Yes |
| Auditor | No | Yes | No |

The server generates UTF-8 incident summaries or case timelines. It rejects stale case versions. A harmless quarantine fixture exercises the blocked state. All scans are simulated. Each file has a SHA-256 checksum, byte count and custody events. Preview and download both check the bytes on the server and in the browser. An issuance event records that the server released the sample. It cannot attest to a person reading or saving it.

File contents and custody records stay outside the shared shift response. Each preview process holds them in memory until restart, with a limit of 100 files, 64 KiB per sample and 2,000 command receipts. The demo actor selector is user-controlled and provides no authentication. Never use real evidence in this preview.

## Verification on DELL

- All 38 tests passed with `node --test backend/scripts/operations-preview.test.mjs`. Five SEC-027 tests cover checksum and access history, role and site restrictions, quarantine, snapshot stability, command validation and retry behavior.
- In a separate local demo shift, both case and dialog links opened the gallery. An accepted summary showed a verified checksum and an additional preview event. The quarantine sample had no preview or download actions. Guard 01 added a case timeline. All three records persisted across a page reload. Desktop and 390-pixel layouts were checked. Download bytes were tested through the API. Saving to disk through the browser was untested.
- Role changes initially selected the newest file. After correction, switching from supervisor to auditor retained the selected older file, cleared its open preview, and removed add and download actions. Moving from Westgate to Central Arcade as Guard 01 required another eligible demo user. Guard 02 saw an empty Central Arcade gallery.

## Remaining acceptance work

Real uploads and camera capture, private encrypted storage, malware checks, authenticated tenant and site isolation, signed access and revocation, durable immutable history, retention and evidence holds remain open. The brief's malicious-file, leaked-link, mid-download revocation, hold and expiry checks require the corresponding production controls. Independent review and original runtime acceptance remain outstanding.
