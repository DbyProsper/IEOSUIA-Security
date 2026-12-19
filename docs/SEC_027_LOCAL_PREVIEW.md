# SEC-027 media and evidence custody preview

## Site incident gallery on DELL, 19 December 2026

Run `node backend/scripts/incident-desk-demo.mjs --custody` and open [the evidence gallery for INC-1001](http://127.0.0.1:53372/#incidents/INC-1001/evidence). This launches a separate synthetic session with the SEC-026 site register. Earlier preview sessions keep their own records.

### Test the checkpoint

1. As **Supervisor · A**, select **Gate camera sample** and **Preview file**. Inspect the file checksum, then expand two consecutive events in **Chain of custody**. The newer event's previous hash should match the older event's hash.
2. Choose **Prepare download**. Revoke it or use **Download file** within 60 seconds. Reloading the page or switching users discards the browser ticket. A supervisor can revoke an outstanding ticket and prepare another.
3. Place a hold with a fictional reason. Refresh and release it with a second reason. Both records remain. The harmless **Quarantine test** has no preview or download controls, even when held.
4. Attach an incident summary or case timeline. Switch to **Auditor · A** for read-only review. **Auditor · B** cannot access Northbank. Guards require a clocked-in shift and their assigned demo device.
5. Follow the incident reference back to the desk. Operators have an explicit link to open the gallery as the site supervisor in this demo. The investigation still requires its own timeline before resolution. That action now deposits a separate snapshot in custody. Resolution and closure verify its bytes. Other samples cannot substitute for it.

### Implementation and limits

The [SEC-027 brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-027--media-and-evidence-custody) identifies SEC-026 and SEC-004 as predecessors. This checkpoint exercises the web and API paths at `/api/preview/operations/site-incidents/{id}/evidence`. The server generates a gate illustration or a text sample. It uses a simulated scan outcome, AES-256-GCM encryption in memory and per-session keys. There is no camera capture, untrusted upload, real malware detection or external object store.

The server appends frozen events with SHA-256 links. The browser checks their sequence and hashes on each successful read, and verifies issued bytes before displaying or downloading them. This checks internal consistency within a response. Independent durable anchoring and protection against wholesale history replacement remain open. There is no permanent storage or authenticated identity. All demo records and keys disappear on restart.

The 60-second signed single-use download ticket and 30-day window after closure are preview choices. Tickets are scoped to identity, site, incident and file. Revocation and hold changes cancel pending access before issue. A grant never appears in a URL. A successful issuance event cannot prove a save to disk or recall bytes already released. Expiry blocks content access while preserving metadata and history. A hold extends access through expiry until release. No scheduled deletion, production retention policy or mid-stream cancellation is implemented.

### Verification

Codex implemented and tested this checkpoint locally. Five SEC-027 test groups passed, covering file and event hashes, simulated quarantine, isolation, duty, forgery rejection, signed ticket expiry and revocation, replay, conflicting holds, incident closure and retention expiry. All 411 tests passed with `node --test backend/scripts/*.test.mjs`.

The in-app browser showed the generated image on desktop and at 375 pixels wide. A supervisor revoked a prepared download, placed and released a hold with separate reasons across reload, attached a summary and triggered a browser download event. The auditor previewed that summary without write or download actions. The other site was denied, the quarantined sample stayed blocked and the case showed three attachments. The browser verified the custody event hashes after reload.

The browser also removed the download and revoke buttons after 60 seconds without a reload and offered a fresh preparation. The gate image checksum and event hash checks both passed on the final preview.

The configured scoped PM helper was missing on DELL. The 11 December snapshot lists SEC-027 and its nine tasks as proposed. Current PM status could not be confirmed. No PM records were changed. Independent review and original runtime acceptance remain open.

## Earlier control room preview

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
