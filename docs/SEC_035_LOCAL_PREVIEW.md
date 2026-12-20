# SEC-035 visitor and contractor site access log

## DELL checkpoint · 20 December 2026

Open the [Northbank Exchange main gate](http://127.0.0.1:53380/#visitors/1-main). To start the preview from the repository root when the port is free, run `node backend/scripts/site-visitors-demo.mjs`. Use one local server. The first run seeds three fictional visits at this post. Reloading or restarting preserves recorded actions.

1. Choose **Guard · A** and **Jamie K**. Record arrival, confirm the separate identity check and verify identity. Confirm and record entry. Reload the page and check the on-site count. Confirm departure and record exit. Under **Closed**, check all five events, the authorizing post and the SAST times.
2. Use **Expired** to see why Mika S cannot enter. Expand **Deny entry** and select a reason to close the invitation. **Exit overdue** shows Lee R, who stays in the contractor count until someone records departure.
3. Choose **+ New visit** if an example has closed or expired. Select a fictional alias, type, reason, vehicle and visit window. Confirm demo site or client consent. An invitation alone cannot establish identity.
4. Compare a closed visit as **Guard · A** and **Supervisor · A · North**. Switch to the service gate, then **Guard · B** at Westgate Logistics. Each post has its own register. Use **Refresh** to update time-sensitive flags and changes from another tab.

### Scope and limitations

- The preview checks the current company, active site, linked post and demo actor on reads, writes and retries. Guards use their main gate. Supervisors can select assigned posts. A second active visit for the same alias is blocked across gates at that site. Entry requires a valid window, a separate identity check and confirmation at the authorizing post.
- As a preview privacy choice, guards see the reference and history after closure with the alias and vehicle hidden. Assigned supervisors retain those fictional details. No personal documents, contact details or private client staff records are requested.
- The visitor API at `/api/preview/operations/visitors/{siteNumber}-{main|service}` uses the demo actor, current shift, company, gate and a request key for writes. Transitions include the visit ID and version. Retrying the same authorized action with its original key and a refreshed shift returns the stored receipt. Local site journals under `.local/sec035-drills.jsonl.visitors-*.jsonl` hold up to 4 MiB per site with a 60-visit limit per post. Only registration stores the guest details.
- This is a fictional training workflow. Demo roles simulate access. Production authentication, retention and deletion, MariaDB persistence and rollback, native mobile verification and original acceptance remain open. No physical gate is connected.

### Verification on DELL

Codex implemented and tested this checkpoint. `node --test backend/scripts/*.test.mjs` passed 452 of 452, including all 13 visitor tests. Coverage includes cross-post access, suspended guard retries, expiry, denial, concurrent admission, recovery after a lost exit response and journal damage. Syntax checks passed.

In the in-app browser, Codex checked both required confirmations for consent and identity, contractor arrival through exit with a reload after admission, five history events, role-based masking, company and post switching, expiry, overdue departure and a separate visitor denial. The entry workflow also fit a 375 px viewport. The Northbank and Westgate test records remain closed. Independent review is pending. The scoped Project Manager helper was unavailable, so live status remains unverified and no PM records changed.

## Earlier in-memory preview

DELL, 15 December 2026. Codex implemented and tested this local SEC-035-WEB preview. Independent review is pending. The configured scoped Project Manager helper was unavailable on DELL. The 11 December snapshot lists WEB as PROPOSED v1. The current workflow remains unverified. No PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-035-visitor-and-contractor-site-access-log) and [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md#sec-035--visitor-and-contractor-site-access-log) place this in F3 Access, high risk, for guards and supervisors on web and mobile. Predecessors are SEC-009 and SEC-003. Original acceptance remains open.

> Visitor check-in/out logs limited identity fields, entry reason and authorizing post

### Test the training shift

Open [Visitor log](http://127.0.0.1:53329/#visitors). To start a fresh shift when the port is free, run `node backend/scripts/visitors-demo.mjs` from the repository root. Restarting discards all changes.

1. At Westgate Logistics, Main gate, choose VIS-004. Record arrival. Confirm the separate demo identity check and choose Verify identity. Confirm and record entry. Check On site, then confirm departure and record exit. Under Closed, check the five history events, actor, post and times.
2. Select VIS-001 under All. This invitation has expired. Expand Deny entry, choose Visit expired and confirm denial. VIS-002 should remain on site with Exit overdue until its departure is recorded.
3. Use + New visit to register a fictional contractor. Choose a reason and vehicle and confirm demo consent. A new visit starts as Expected. If the initial four-hour example has expired, a new visit also lets you repeat step 1.
4. Switch to Supervisor 01, then Westgate Logistics · Service gate. The main gate records should disappear. Switch back to see them again. Refresh updates the displayed expiry and changes saved in other tabs. Navigation discards unsaved input.

### Preview decisions and limits

- The register uses fictional aliases, vehicles, preset reasons and one-, four- or eight-hour windows. A guard sees their assigned main gate. The supervisor can switch between assigned posts. Demo roles simulate permissions. They provide no authentication or independent review.
- The server checks expiry on each operation. It blocks repeat active invitations for an alias at the same post and requires separate confirmations for identity, entry and departure. Denial closes a visit without admission. An overdue admitted guest still needs an exit.
- GET and POST under `/api/preview/operations/visitors/{siteNumber}-{main|service}` scope records by demo company, site and post. A retry uses the original request key and body. The server checks access again and returns the original receipt with the current register. There are up to 60 visits per post, with six shown initially.
- This in-memory preview has no live gate integration or real personnel records. Production authorization, retention policy, MariaDB persistence and rollback, native mobile testing and independent sign-off remain outstanding.

### Verification

`node --test backend/scripts/visitors-preview.test.mjs backend/scripts/inspections-preview.test.mjs backend/scripts/event-stream-preview.test.mjs backend/scripts/operations-preview.test.mjs backend/scripts/communications-preview.test.mjs` passed 90 of 90 including eight SEC-035 tests. Syntax checks passed. Coverage includes expiry, foreign gates, repeat entry, concurrent changes, revoked rights, private-field exclusion and replay after a lost exit response.

Codex exercised arrival, keyboard verification, admission, exit, denial, contractor registration and post switching in a separate browser shift across desktop, 820 px and 390 px layouts. A clipped register footer at phone width prompted a height adjustment and mobile control reordering. The fresh shift displayed all four rows and the complete footer at 390 px after correction. The automated suite passed again.
