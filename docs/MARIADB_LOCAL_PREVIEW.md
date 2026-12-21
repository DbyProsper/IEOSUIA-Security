# DELL database checkpoint

## Open the workspace

The [platform tour](http://127.0.0.1:53400/platform) is available with or without a demo session. Drag the shield or use the arrow keys to turn it. Home resets the view. Pause motion to stop the floating shield and scroll effects. The tour also respects the system reduced-motion setting. Choose a capability to open its demo, or follow the missed patrol example from alert to handover.

Start at [IEOSUIA Security](http://127.0.0.1:53400/). Choose **Sign in with IEOSUIA Auth** and **Continue as Operations desk**. This is a simulated account. Do not enter real credentials or operational details. A saved workspace link reopens its page after consent.

[Overview](http://127.0.0.1:53400/#overview) shows the selected demo operator’s site. Use **Refresh overview** after another tab saves changes. **View all** opens the site register and **View inbox** opens SLA rules for that site. The collapsible control room examples use separate shift fixtures. Open a heading to see its pages, or use **Find a page** to search across sections. On a phone open **Menu** first. **Clients & billing** includes the [client portal](http://127.0.0.1:53402/). Signing out on either surface ends the shared demo session. Sessions expire after 30 minutes or a preview restart. Save work before signing out. Browser-local offline drafts remain on the device.

### SEC-002 local identity boundary

The [DELL client configuration](../backend/scripts/ieosuia-auth.dell.json) registers both callback paths with an in-process simulator. The check suite uses its own ports. The preview uses state, nonce, a one-use code, S256 proof and an ephemeral RS256 key. It checks the issuer, audience and account tuple before creating an opaque HTTP-only session. Both HTTP applications and the live feed require a current demo session. Existing role pickers deliberately simulate multiple people and organizations. This setup is only suitable for fictional data on loopback. Earlier standalone fixture servers and the separate branch development harness retain their own boundaries.

Central IEOSUIA Auth remains `BLOCKED_EXTERNAL` under the [Auth handoff](SEC_001_E5_AUTH_SOURCE_HANDOFF_MAPPING_2026_11_21.md). The local configuration cannot enable an external issuer. Real sign-in needs a Security sandbox registration, approved endpoints and redirects, key and revocation handling, current provider checks, persistent identity links and server-resolved company and site permissions in place of demo actors. SEC-002 acceptance and independent review remain pending.

### Local verification on 21 December 2026

Codex on DELL implemented and tested this checkpoint. The first browser sign-in failed the origin check. The same-origin referrer policy fixed the form submission while retaining the origin check. The final run passed 506 script tests and 19 database checks. In-app browser checks covered the landing pages, signed-out deep link, shared session, search, nine expandable headings, all 49 available grouped operations routes on desktop and phone layouts, Overview, portal access, live feed and sign-out. These were navigation checks, not a full retest of every form. No distinct reviewer has signed off. The local scoped Project Manager helper was unavailable.

## Register checks

Use [the MariaDB workspace](http://127.0.0.1:53400/#inspections) with fictional data. Connected screens display **MariaDB**. **Loading** and **Saving** track active requests. **Pending sync** means the clock event is still in the current browser tab. **Saved** appears after the server commits and the page checks the receipt. Hover over the operations badge to see the receipt ID. **Recovered** means the same request returned its earlier receipt. For **Unconfirmed**, recover the original request or check the history before entering a new request.

| Scope | First browser check | Follow-up check |
| --- | --- | --- |
| [SEC-034 Inspections](http://127.0.0.1:53400/#inspections) | Open INS-A-1-001 at Northbank | Check 67%, the evidence references and the reported and verified fix |
| [SEC-035 Visitor log](http://127.0.0.1:53400/#visitors) | Check the closed contractor record as Guard A | Switch to Supervisor A North and compare the guest, vehicle and five events at Main gate |
| [SEC-036 Equipment](http://127.0.0.1:53400/#equipment) | Select the Northbank radio EQ-A-101 as Logistics A | Check Returned and the four signed steps for loan 1 |
| [SEC-037 Vehicles](http://127.0.0.1:53400/#vehicles) | Open DEMO-101 as the A North fleet officer | Check both inspections, the workshop record and the next service at 56,700 km or 21 March 2027 |
| [SEC-038 Trips](http://127.0.0.1:53400/#trips) | Select TR-A-001 in A North | Compare source and receipt times, the duplicate and the older point. Check the vehicle is released after completion |
| [SEC-039 Leave](http://127.0.0.1:53400/#leave) | As the A North manager, open LV-A-N001 for 22 Dec | Confirm both assignments remain and only one guard is available. For a new request, use a different open date |
| [SEC-040 Client portal](http://127.0.0.1:53402/) | Read Client A's Northbank SLA report | Reload to verify the same report ID, then switch to Client B and check site access |
| [SEC-041 Analytics](http://127.0.0.1:53400/#analytics) | Generate a scoped operations report | Regenerate with the same filters and unchanged sources, compare receipt IDs and export CSV |
| [SEC-042 SMS and push](http://127.0.0.1:53400/#notifications) | As Operator A, inspect the SMS and push delivery history | Check the single SMS charge and two push attempts. For another simulation choose Lose confirmation after acceptance, reload and recover |
| [SEC-043 QR credentials](http://127.0.0.1:53400/#qr) | Inspect North perimeter checkpoint 01 as Company admin A | As Guard A, compare the active and revoked samples. After eight hours replace the expired demo credential first |
| [SEC-044 Client billing](http://127.0.0.1:53400/#billing) | Choose a draft such as CHG-202 and approve as Company owner · A | As Finance · A choose Lost response, send, reload, look up the receipt and reconcile |
| [SEC-045 Subscription](http://127.0.0.1:53400/#subscriptions) | With an inactive company, review Core, authorize and open demo checkout, then simulate browser success | Confirm access stays inactive. As the same company’s Platform admin simulate Payment verified, then repeat the callback |
| [SEC-046 Site map](http://127.0.0.1:53400/#maps) | Run Reading expires in 5 seconds and reload after expiry | The overlay stays hidden. Try Provider outage to see the cached site |
| [SEC-047 Offline queue](http://127.0.0.1:53400/#offline) | Queue a clock-in as Guard · A and sync with Lose first receipt | Reload and reconnect in sequence. As Supervisor · A keep the conflict as evidence and refresh |
| [SEC-048 Location privacy](http://127.0.0.1:53400/#privacy) | Start with an empty company. If duty ended, use Company admin · B to assign the next duty. As Guard · B allow a sample, capture it, withdraw and try again | Check the refusal. With one-day retention, Company admin · B can advance 24 hours to check removal and history. This expires all due samples for that company, including attendance evidence |
| [SEC-049 SLA automation](http://127.0.0.1:53400/#sla) | Run a dry test and note its receipt | Refresh and compare the version. After a restart, run a fresh test before review |
| [SEC-050 Release readiness](http://127.0.0.1:53400/#readiness) | Run five checks and switch to Operations | Rehearse a step, refresh and check the next step and release hold |
| [SEC-005 Company settings](http://127.0.0.1:53400/#settings) | Change the report heading as Company owner · A | Check change history, then switch to Company B and compare |
| [SEC-007 Customers](http://127.0.0.1:53400/#customers) | Edit a fictional contact and save the consent selection | Refresh and compare the contact, eligibility and change history |
| [SEC-008 Contracts](http://127.0.0.1:53400/#contracts) | Amend SVC-201 as Account manager · A, save and submit | As Company admin · A approve the demo version. Compare the effective dates and acknowledgement targets |
| [SEC-009 Guard posts](http://127.0.0.1:53400/#posts) | Add a building at Northbank and save a draft post in it | Refresh and check the building, instructions and post code together |
| [SEC-010 Geofences](http://127.0.0.1:53400/#zones) | Check the far sample and save a 125 m draft | Check that the active 100 m boundary still flags the 160 m sample |
| [SEC-011 Guard profiles](http://127.0.0.1:53400/#staff) | Add a fictional applicant with a unique DEMO reference | Refresh and compare the staff ID and history. Termination is permanent in this demo |
| [SEC-012 Licences & training](http://127.0.0.1:53400/#certifications) | As HR · A submit Guard 12's licence renewal | As Supervisor · A · North verify the sample and compare shift eligibility |
| [SEC-013 Device enrollment](http://127.0.0.1:53400/#devices) | As Guard · A request the spare handset, then approve as Supervisor · A | Activate as the guard in this browser. Revocation blocks this handset across restarts |
| [SEC-014 Staffing](http://127.0.0.1:53400/#staffing) | Save a requirement with more guards than are available | Reopen the draft and compare the shortages |
| [SEC-015 Schedule](http://127.0.0.1:53400/#schedule) | Assign an eligible guard on a future date and propose a roster | Publish as a manager and check the version, remaining gaps and change history |
| [SEC-016 Swaps](http://127.0.0.1:53400/#swaps) | As the assigned guard, request an eligible replacement | Approve as manager and compare the new roster with the swap history |
| [SEC-017 Attendance](http://127.0.0.1:53400/#attendance) | During a published shift, allow fictional readings and try Outside zone followed by At the gate | Check the exception, the accepted clock-in and supervisor review after reload |
| [SEC-018 Corrections](http://127.0.0.1:53400/#corrections) | After a clock-out attempt, propose a supported time as supervisor | Decide as HR and compare effective times to the unchanged clock evidence |
| [SEC-019 Timesheets](http://127.0.0.1:53400/#timesheets) | Review a week in HR and check for missing attendance | Finance can only approve a reconciled review. Compare the downloaded export with its receipt |
| [SEC-020 Patrol routes](http://127.0.0.1:53400/#routes) | Change checkpoint order, approve as supervisor and publish as manager | Check the new order and the previous route version |
| [SEC-021 Checkpoint scans](http://127.0.0.1:53400/#scans) | Use the next QR or NFC example on an active run | Compare accepted and rejected receipts with the number credited |
| [SEC-022 Patrol execution](http://127.0.0.1:53400/#runs) | Check the next stop or close an unfinished patrol with a reason | Compare recorded and missed checkpoints after reload |
| [SEC-023 Patrol escalations](http://127.0.0.1:53400/#escalations) | Acknowledge a case and offer a handover | Confirm ownership changes only when the recipient accepts |
| [SEC-024 Occurrence book](http://127.0.0.1:53400/#occurrence-book) | Append a correction as Supervisor A | Check that both entries retain their author and time after reload |
| [SEC-025 Shift handover](http://127.0.0.1:53400/#handover) | Review the open items during a scheduled duty and sign for a relief supervisor | Switch to the recipient and check the two signatures after acknowledgement |
| [SEC-026 Incident desk](http://127.0.0.1:53400/#incidents) | Report a fictional issue, triage it and assign it | Find the same timeline after restart and check the other company cannot see it |
| [SEC-027 Evidence and custody](http://127.0.0.1:53400/#incidents) | Open a case and add an incident summary and a quarantine sample | Verify the summary checksum, hold and access log. The quarantine sample has no preview |
| [SEC-028 Investigations](http://127.0.0.1:53400/#investigations) | Assign a supervisor and complete a dated action with accepted evidence | Submit for manager verification. Check the [follow-up report](http://127.0.0.1:53400/#investigations/report) and the original custody link |
| [SEC-029 SOS drill](http://127.0.0.1:53400/#sos) | Check the operator timeline for SOS-1001 | Verify the receipt, elapsed deadline, acknowledgement and supervisor outcome |
| [SEC-030 Alert queue](http://127.0.0.1:53400/#alerts) | Choose Operator 2 in A and inspect ALT-A-002 | Check the prior owner, reassignment reason and fresh acknowledgement after refresh |
| [SEC-031 Response drill](http://127.0.0.1:53400/#responses) | Select Responder 01 in A | Review the five timestamps on RSP-A-001 and check company B cannot see it |
| [SEC-032 Messages and radio](http://127.0.0.1:53400/#communications) | As Operator 1 in A, check Guard A's delivery history and the radio log | Try a fictional message with simulated lost confirmation. Retry the same request and check for one entry |
| [SEC-033 Live feed](http://127.0.0.1:53400/#stream) | Disconnect the feed, add one demo event and reconnect | Check for one recovered event. Load older events and switch to company B |

## Running locally

From the repository root in PowerShell 7, run `.\backend\scripts\mariadb-preview.ps1`. The launcher starts MariaDB on 127.0.0.1 port 53406 if necessary and runs the web app on port 53400. Only one app can hold the writer lock per database. The server runs locally with no Windows service or automatic startup at login. Stop the foreground web process with Ctrl+C. Use `.\backend\scripts\mariadb-preview.ps1 -StopDatabase` after closing both web processes if the database should also stop. Reload open tabs after restarting because the synthetic shift ID changes.

`-Check` serves separate test records on port 53401. With that test server closed, `-Test` runs the MariaDB integration checks against the check database. It adds synthetic history, deliberately disconnects its own writer and restarts the app. The normal demo register capacity limits apply to repeat runs. Neither option writes to the DELL workspace.

Client portal runs alongside Operations on port 53402 for DELL and 53403 for checks. For an older installation, close each web process and run `.\backend\scripts\mariadb-preview.ps1 -Migrate -Check` and `.\backend\scripts\mariadb-preview.ps1 -Migrate`. Under the writer lock each migration creates the sample table if missing, grants sample access, then adds missing company streams in a transaction and verifies the total of 76. Keep the existing data directory.

## First install on an empty local checkout

DELL is already initialized. Keep `.local/mariadb-preview` private and intact. Its keys use Windows protection tied to the current account. Copying the data folder alone cannot reproduce this setup. Never commit, share or print the keys.

1. Verify and extract the [MariaDB 11.4.14 portable Windows package](https://archive.mariadb.org/mariadb-11.4.14/winx64-packages/mariadb-11.4.14-winx64.zip) into `.local/mariadb-11.4.14-winx64`. Expected ZIP SHA-256 is `9d9b410eb7b65f6616f29d933d76ee90cf7af4ba179a2d437e0f09f5bf6650df`.
2. Verify and extract [Node 22.20.0](https://nodejs.org/dist/v22.20.0/node-v22.20.0-win-x64.zip) into `.local/node-v22.20.0-win-x64`. Expected ZIP SHA-256 is `bb819d6eb8f5bfda294bbc83a7e4ec6539da67c4233d54b0d655b9248b15e29d`. The launcher checks the executable digest.
3. Provide the locked backend dependencies including `mariadb@3.5.5`. DELL has only the connector dependency tree installed for this preview. A full development checkout can use `.local\node-v22.20.0-win-x64\npm.cmd ci --prefix backend --ignore-scripts --no-audit --no-fund` on an empty backend installation.
4. Run `.\backend\scripts\mariadb-preview.ps1 -Initialize` once. This creates isolated check and DELL databases from `backend/scripts/mariadb-preview.sql`. The launcher refuses an existing data directory or occupied port. If initialization fails, preserve the directory and inspect the error before proceeding.

## Storage and boundaries

A regular InnoDB transaction advances one company and register version with a compare-and-set on its prior digest and inserts an event with the original command key, request ID, actor, UTC event time and payload. Site registers use a site scope. Fleet and trips use company scopes to preserve cross-branch moves and reservations. The existing API checks actor and branch access. The schema restricts inserts to configured streams. The web account cannot update or delete event rows. The local demo role picker does not authenticate a real operator.

On startup, replay verifies sequence, metadata, SHA-256 links, head and domain transitions. The app serializes register operations, checks the database lock and heads before reads, and publishes changes after commit. An ambiguous failure stops further register access until restart. No write falls back to files. Hash links detect accidental damage within the local trust boundary. A database administrator could still rewrite history. Each stream is limited to 4 MiB. There is no production retention, failover or backup certification.

The original standalone exercises remain separate. SEC-037 and SEC-038 already had different fleet histories, so this workspace starts with a fresh fleet. It does not merge older JSONL files. To roll back the preview, stop the database-backed web app and use the original standalone launchers. Preserve both databases for recovery. There is no reverse export or destructive down migration.

## SEC-034 through SEC-038 storage boundaries

This batch extends the existing MariaDB registers. It needs no schema change. **Ready** indicates that a read succeeded. A write gets its own receipt. These five registers recognize upper and lower case versions of a UUID as the same command key. A different command using the same key is rejected.

- Inspection recovery checks the score against the answers, the simulated evidence against the inspection and the corrective actions against the findings. A supervisor reports the fix before a manager can verify it.
- The visitor log stores guest details once per visit. New identity, admission and departure events retain explicit confirmations. Earlier events keep their original fields. Expired invitations cannot progress to admission. An overdue departure can still be recorded.
- Equipment recovery checks the holder against the company roster and preserves the named holder throughout each loan. The guard signs the return before logistics records the inspected condition. A dispute requires a supervisor decision.
- Vehicle recovery checks the original service and inspection dates against the day of the event in SAST. Current warnings are calculated when the register is read. Photo references are simulated.
- Trips restore the original simulated source time and provider ID, including readings waiting for retry. An open trip reserves the vehicle. A point at least five minutes old is stale. Completed trips show historical readings and release the reservation.

## SEC-029 through SEC-033 storage boundaries

The MariaDB workspace now uses the existing company response stream for the five control room screens. An existing SEC-024 installation needs no extra tables. The standalone file exercises keep separate histories. No former JSONL journals are imported. All actions are local simulations. No person is contacted, tracked or dispatched.

- The SOS deadline runs from receipt. Startup checks overdue drills before serving requests. A guard tap held offline has no confirmed receipt until the server accepts it. Use the displayed backup procedure when disconnected. An exact retry can recover a committed receipt after fresh device and duty checks. A new tap from an expired shift is rejected.
- The alert queue rebuilds critical incidents and escalated SOS drills from their committed records. Patrol escalation adds a separate intake record. Startup checks for missing patrol intakes by source. Ownership, reasons and acknowledgement history replay in order. Reassignment requires fresh acknowledgement.
- Response requests and status changes keep their original actor, responder, reference and time. Active responses prevent queue resolution. Completing a response leaves alert closure to its owner.
- Chat, bulletins, simulated receipts, radio logs and changes to guard mailbox access survive restart. Access removal and regrant withhold earlier pending deliveries. Drafts and the button for retrying lost confirmations last only in the current view. Use fictional content.
- The live feed projects saved alert and response changes and stores demo samples. A reconnect in the same session restores missed events. After server restart, reload and sign in for a fresh scoped snapshot. Earlier cursors expire. The socket checks database availability on connection and heartbeat. Its history excludes message text and alert notes.

## SEC-024 through SEC-028 storage boundaries

- A company response stream preserves each site's initial book entries, subsequent entries, corrections and changes to open items. Corrections leave earlier text intact. Signed handover packages preserve the checklist, roster assignment, outgoing note, recipient changes and acknowledgements. A changed checklist or assignment requires a fresh review.
- The site incident desk restores assignments, severity, state and actor history. Live site handovers settle SLA deadlines before computing the review digest. They exclude the older three-digit example incidents. Signed historical checklists remain unchanged. Earlier all-site exercises remain shift-specific. Rebuilding a critical incident restores the same queue entry.
- Only generated evidence samples are supported. Scanning and quarantine are simulated. The journal stores encrypted sample bytes, metadata, checksums and custody events. Each database uses its own Windows-protected vault key. Preserve the original keys and data under the same Windows account. Restart invalidates download tickets. The 30-day access limit after incident closure respects holds and does not purge the journal.
- Action completion and its custody link share a single commit. Reopening an action preserves its former completion and evidence in history. Manager verification closes the investigation. Incident resolution and closure are separate.

## SEC-019 through SEC-023 storage boundaries

- The company timesheet register preserves review, return and approval history, checksums, export content and download receipts. Changed source intervals require a fresh review. Downloading a file sends nothing to payroll.
- Routes preserve site references, versions and ordered checkpoint identities. An existing patrol keeps its original route when a newer version becomes effective.
- Run transitions and scan decisions replay in order. A rejected scan leaves a receipt without credit. Original stop times, missing stops and early closure reasons survive restart. Unused proof tickets expire on restart. Unsent offline drafts remain local to the tab.
- The SLA register saves the patrol case, deadlines, demo clock offset, on-call roster, local delivery attempts, acknowledgements and handovers. The demo checks deadlines again at startup. A committed attempt is counted once. The control room keeps a persistent intake for escalated patrol cases. No real notification or dispatch is sent.

## SEC-014 through SEC-018 storage boundaries

- Staffing keeps the initial requirements, dated drafts, activation decisions and change history. Published shifts keep stable assignment IDs. The fixture planner skips days with existing history, including working drafts. A date without available staff can have open gaps.
- A swap approval commits the published roster revision and the replacement decision together. Requests leave the original guard assigned until approval. Decisions require different demo roles. No messages leave this PC.
- Attendance uses two company streams. A single transaction writes the clock decision and the privacy audit with the expiring synthetic sample. The attendance journal retains a sample reference, timing, device and flags. Sample measurements remain in the existing retention table. If the demo duty has ended, use Company admin under Location privacy to assign the next duty. A guard still needs permission, a current device binding and an eligible published shift.
- The attendance stream also stores supervisor notes and separate correction entries. A supervisor proposes, HR decides, and only an applied change modifies the effective interval. Fresh session and scope checks still apply on replay. The timesheet preview reads the reconstructed intervals.

## SEC-009 through SEC-013 storage boundaries

- The first database launch records the demo buildings, post IDs, guard identities and document dates. Earlier unsaved in-memory edits cannot be recovered. New sites load before their contracts. The preview applies final archive flags after replaying the contracts.
- Geofences store boundary versions, reviews, decisions and fictional sample names. The plot reconstructs the sample reading. Current site access and map consent still gate the history.
- Employment transitions and eligibility checks retain their original receipts. A new assignment uses the current employment and credential rules. The startup planner leaves gaps when a demo guard is ineligible for the date.
- The licence register saves submissions, decisions, shift checks and expiry reminders. The daily check uses SAST and retains the same reminder per credential and state. New staff do not receive fixture credentials on restart.
- Device enrollment and SEC-047 share the same company history. The first upgrade pins previously unsaved demo handset expiries and preserves existing recorded dates. The app restores owners, guardians, public keys, state and receipts. Browser private keys stay local to the browser. A pending activation gets a fresh challenge after restart.

## SEC-039 through SEC-043 storage boundaries

- Leave history retains requests and decisions by company, branch and guard. Startup rebuilds the sample roster before applying approved absences. Recovery checks dates against the request calendar and validates the staffing impact and acknowledgement recorded at approval. The queue worker waits until the real clock resumes.
- The portal saves published SLA reports for the existing demo contracts. Analytics saves scoped summaries, rows and a source digest. Opening a report can save a new snapshot. Reuse requires the current profile and matching data. Permissions are checked again for drill-down and export. Portal evidence and downloads carry the displayed report ID. A changed publication requires refresh. Analytics rechecks both saved periods against the stored source rows. After restart generate a fresh export binding. Underlying contract, publication and operational fixtures keep their existing lifetimes.
- SMS and push save consent changes, template approvals, simulated charges, delivery history and queued jobs together. The journal uses a command ID derived from the channel, actor and request key. Recovery checks consent versions, approved templates, retry order and charges. The outbox resumes pending jobs with their original expiry. Only the mock provider runs.
- QR saves synthetic exercise IDs, credential transitions, original eight-hour expiries and verification history. The mock issuer signs restored claims again with a fresh in-memory key. An isolated simulator checks recorded outcomes at the original event times. Expired credentials need revocation and replacement. External proofs stay outside this preview. SEC-021 preserves scan receipts separately.

## SEC-049, SEC-050, SEC-005, SEC-007 and SEC-008 storage boundaries

- SLA automation retains versioned policies, simulation snapshots and user command receipts. In the database preview, incident obligations use SEC-026 site reports. The rule watches New reports until triage. The original simulation records the category, state, report ID, version and timing. The report time includes the SLA simulator offset at intake, so earlier patrol jumps do not consume a new report’s window. Notes and evidence stay in the desk. Trigger and transition history reconstructs deadlines, rerouting, reminders and acknowledgements on restart. SEC-023 restores patrol cases, the demo clock offset, local inbox attempts and on-call changes. A draft from a previous shift needs a new dry run.
- Readiness stores the original five synthetic results, checksum and runbook, review and hold receipts. The release stays on hold. The simulated restore and failover exercises do not certify the database, hosting or production recovery.
- Settings save the company's preferences and before/after history. Internal Analytics reads the current policy. Restricted flags remain off.
- The directory stores fictional customer and contact identities, consent, revocations and change history. The actor-scoped client key is stored alongside a separate journal UUID. Eligibility is calculated from current relationships. This screen never sends a message.
- Contract history reconstructs drafts, submissions, decisions and dated terms in the Operations preview. Select an approved version to view its first day. Existing site fixtures and the standalone client portal use their own demo data. No signature, real contract or charge is created.

## SEC-044 through SEC-048 storage boundaries

- The five registers treat letter case as equivalent for command UUIDs. Existing session, device, role and company checks still apply. The UI distinguishes a write in progress from a saved, recovered or unconfirmed result.
- Recovery checks the invoice approval lines and provider ledger, reconstructs mock subscription transitions, and recomputes map visibility at the original event time. It also checks offline event classification and the supervisor decision against the recorded action. Privacy recovery compares duty, consent, policy, counts and version changes with the saved audit trail before serving requests. These consistency checks do not authenticate external providers.
- Billing persists the source quote, approval, simulated provider response, credit and reconciliation. Contract changes keep their existing lifetime. The first lost response can be recovered by looking up its source.
- Subscriptions persist the checkout intent, terms, accepted callback bodies, sequence and suspension. A new in-memory mock signing key is used on restart. Repeating a simulation signs the stored body again. Only verified provider events grant access.
- Maps rebuild synthetic packets from scoped scenarios and original timestamps. Freshness still runs while the app is closed. No device coordinates or provider secrets are stored.
- Offline capture stays in IndexedDB until the server returns a matching receipt. Keep the same browser profile and port. The database preserves public key bindings, expiry after binding, enrollment, revocation, queue decisions and delivery order. Each restart still requires fresh signed proofs. Browser storage from older shift-only demos remains separate. Losing the browser key requires enrolling a spare. The check suite uses the primary B handset for its temporary signing key, so use A for manual queue tests on the check server.
- Location privacy persists policy, duty, consent, simulated time, disclosure decisions and refusals. Current synthetic samples, including attendance samples, live in a separate deletable table with a digest checked on startup. Each change commits that company's current set and audit entry together. Expiry runs while the app is active and on policy access. Reports are generated once. Downloads, database backups and physical media erasure are outside this demo. Attendance sessions and roster fixtures retain their existing lifetimes.

## Local evidence · 21 December 2026

Codex implemented and tested the preview on DELL. The five first checks used separate application restarts, including one full database restart. The second five used reloads. The in-app browser showed the saved actions and the vehicle reservation. Tests used the separate check database. No real visitors, guards, provider calls or dispatches were involved.

Setup first stopped on a hostname account ignored by the loopback server. Provisioning now selects local accounts. A background Windows PowerShell module import failed and PowerShell 7 worked. An initial inspection save was unconfirmed due to the idle connection timeout. No inspection event was written. The corrected connection uses a heartbeat and bounded queries. A repeat visitor test hit the existing open-guest conflict and now checks the prior receipt. An early probe during database restart saw connection refusal before the listener became ready. The subsequent browser and database readbacks succeeded.

Node 22.20.0 passed 502 existing script tests and eight MariaDB integration checks. The checks covered the writer lease, web grants, tenant isolation, duplicate commands, rollback, concurrent edits, recovery of receipts, reservations, and loss of the database connection. On the 624 px in-app screen the SOS shortcut initially hid the storage badge. After adjusting the narrow layout, all five clean DELL screens showed their database label and original fixture state.

For the second batch, Codex tested each module in the DELL in-app browser against the check database. Approved leave survived restart and showed coverage falling from two guards to one. A client report retained its ID after restart. An initially broken portal link referenced the wrong variable and was corrected. Analytics blocked an outdated export and regenerated ten rows after a simulated incident. Lost SMS confirmation recovered after restart with one simulated charge. A queued push succeeded on its second attempt. A revoked QR stayed revoked through restart and its verified replacement restored six ready checkpoints. The main workspace also passed a five-screen browser check. Those reads created demo report snapshots.

The first new QR integration assertion incorrectly expected a rejected scan to advance the credential version. The corrected test checks unchanged state and one audit event after replay. All 14 database checks passed, including stale export rejection, outbox recovery, old-shift rejection and job processing across restarts.

After the startup clock fix, all 502 script tests passed again. The DELL restart preserved the client report and QR credential IDs. Operations analytics reconciled nine rows and used a new snapshot ID. Rebuilt roster assignments can change the source digest even when the totals match. Historical snapshots remain in MariaDB. The UI only shows the current authorised projection.

For the third batch, Codex tested SEC-044 through SEC-048 in order in the in-app browser, restarting the check application between each initial write and recovery check. Finance recovered and reconciled INV-201-20261215. A browser success left access inactive and a repeated verified callback left the next sequence at 2. An expired overlay stayed hidden. A lost clock-in receipt recovered once, with one item kept as evidence and zero applied. Withdrawal blocked the second sample and advancing the demo clock removed one sample while keeping the refusal. All 502 script tests passed. All 19 database checks passed twice, including loss of the writer connection and verification of sample deletion. An old test tab pointed at the stopped check port and showed connection refused. A fresh tab on port 53400 verified the MariaDB badge and controls on all five screens.

### Fourth batch on 21 December 2026

Codex implemented and tested each checkpoint in order on DELL. Each in-app browser test saved to the isolated check database, restarted the application and verified recovery before work began on the next module.

1. SEC-049 restored the original dry-run receipt. Review against a new shift was rejected. The updated page warns about a previous shift and hides that action.
2. SEC-050 initially stopped at startup because the binding check ran too soon. After moving it, all five simulated checks passed. Operations resumed at step two with release held.
3. SEC-005 restored the edited report heading and version 2 history. Company B retained its own heading.
4. SEC-007 retained the same contact ID, withdrawn consent and change record. Company B only showed its own customer.
5. SEC-008 restored the original five-minute acknowledgement target through 21 December and the new seven-minute target from 22 December. Codex used both demo profiles to test the workflow. This is a role simulation.

The first regression run passed 504 of 506 tests. Profile key reuse incorrectly masked a duplicate reference and an incorrect shift returned a key conflict. After correcting both and extending the database checks, all 506 script tests and all 24 MariaDB checks passed. The latter include simulated restore failure, exact retries, version boundaries and loss of the writer connection. The main database migration verified 52 streams. All five screens showed MariaDB in the main workspace with the original demo records.

The live scoped Project Manager helper was unavailable here. Independent review and original runtime acceptance remain pending. This checkpoint integrates the existing local Node preview. It does not mark the production NestJS modules or source acceptance criteria complete.

## SEC-009 through SEC-013 verification on 21 December 2026

Codex implemented and tested these changes locally on DELL. Each in-app browser check used the isolated check database and a web server restart before work moved to the next module.

1. SEC-009 restored post AX09 under DELL Annex with its original instructions.
2. SEC-010 restored the 125 m draft alongside the effective 100 m radius and retained the outside flag on the 160 m sample.
3. SEC-011 retained A-0008 and its termination history. Both the new shift and device checks returned blocked.
4. SEC-012 kept Guard 12 blocked during renewal. The supervisor demo profile verified the sample. The licence dates, review history and eligibility survived restart.
5. SEC-013 restored a pending enrollment, then retained the owner, seven-day expiry and four transitions after activation and revocation. Uploads remained blocked.

The first device screen showed Local API despite a successful save. Mapping it to the shared offline register corrected the badge. Some browser assertions timed out on hidden options and collapsed text. The visible directory buttons and receipts confirmed the changes without repeating the submissions.

Integration tests exposed a startup assignment before the renewed licence became valid, a writer lock unavailable on rapid restart and an attempt to open operational visitor storage for a new planning site. The planner now respects date-specific eligibility, clean shutdown explicitly releases the writer lock and visitor and equipment storage stays scoped to the original shift sites. The final MariaDB run passed all 29 checks, including a rejected protected upload after revocation and unavailable reads on all five registers after connection loss.

All 506 script tests passed. The main DELL migration verified 60 streams. All five pages displayed their own records and the MariaDB badge in the in-app browser.

Codex used both guard and supervisor demo roles for workflow testing. The private Project Manager helper was unavailable on DELL. Distinct independent review and original runtime acceptance remain pending.

## Platform tour and SEC-014 through SEC-018 verification on 21 December 2026

Codex implemented and tested these changes on DELL with synthetic records. The in-app browser covered the desktop and phone tour, shield rotation, keyboard reset, pause, the missed patrol example and the Workforce demo link through simulated sign-in. The first schedule browser reload was too early during server startup. A fresh tab connected after the listener was ready.

1. The five-guard overnight requirement retained seven shortage windows across restart.
2. A published roster kept the assigned guard, one gap and three history entries. The published shift was available for cover after restart.
3. The initial swap write returned unavailable because its receipt lacked the actor field. After the fix, Guard 11 requested relief, the manager applied Guard 13 and roster v2 survived restart.
4. The expired demo duty required a new assignment and consent. An out-of-zone clock attempt left the guard off duty, the in-zone clock-in succeeded and a flagged clock-out left the guard on duty. The supervisor note and original evidence survived restart.
5. A proposed clock-out stayed pending until HR approval. The applied interval, all three events and the three correction entries survived reload and database replay.

All 507 script tests and 34 MariaDB checks passed. Both migrations verified 66 streams. The main preview loaded all five screens with the MariaDB badge. The isolated check database contains the manual workflow examples. The attendance and correction integration checks compare restored records with the existing check data. The final pointer movement and focus styling were checked separately in the in-app browser using the keyboard and spin controls. Free dragging on a physical touch device remains unverified.

Codex exercised the separate demo roles. The scoped Project Manager helper was unavailable locally. Distinct independent review, live identity integration and original runtime acceptance remain pending.

## SEC-019 through SEC-023 verification on 21 December 2026

Codex implemented and tested these checkpoints locally with synthetic records. Each screen was exercised in the in-app browser before moving to the next checkpoint.

1. HR and Finance saw missing attendance block review. An isolated MariaDB fixture with complete attendance verified 105 regular minutes and 15 overtime minutes, approval and exact export after reopen. An initial comparison included JavaScript-only undefined fields. The corrected test compares the JSON representation used by the API.
2. On the check database, the supervisor approved the reordered route and the manager published version 2. West fence remained first after reload. PAT-001 kept version 1.
3. On DELL, a wrong-site QR and a reused proof were rejected. Main gate QR and West fence NFC were credited. The supervisor saw four receipts and two of six stops completed.
4. After restarting the preview, North entrance remained next. Closing the run early preserved two recorded and four missed stops. One check launch failed to confirm the listener during migration. The later database checks completed successfully.
5. Advancing the demo clock produced one escalation. A refresh interrupted the first handover interactions. The page now cancels stale reads when submitting. Operator 1 retained the pending offer across restart. Operator 2 accepted it and remained owner after reload.

Both databases reached 74 streams. The full script suite passed 507 tests before final changes to cancellation and polling. All 39 MariaDB checks and the final 52 focused tests passed, including three new tests for commit failure, downtime and incomplete-run replay.

Codex used the separate demo roles. The scoped Project Manager helper was unavailable on DELL. Distinct independent review and original runtime acceptance remain pending.

## SEC-024 through SEC-028 verification on 21 December 2026

Codex used fictional records and tested each checkpoint in the DELL in-app browser before moving on.

1. Supervisor A corrected OB-01-0002 with OB-01-0004. Client A retained read-only access to both entries. Company B saw its own site.
2. Supervisor A and Relief supervisor A signed the three-item handover. Restart preserved both signatures and the corrected open occurrence.
3. Operator A reported, triaged and assigned INC-1001. Version 3 survived restart and Operator B could not see the case.
4. The first attachment write failed because the custody receipt lacked the actor ID. The screen incorrectly reported capacity. After fixing the receipt and database error handling, a restart showed an empty gallery. EV-1001 then saved, passed checksum verification and retained its hold. Quarantined EV-1002 had no preview.
5. The manager assigned Supervisor A, who completed INC-1001-A1 with EV-1001 and submitted the conclusion. Manager verification, the deadline and the linked custody event survived restart. The report showed the action as completed. The incident remained assigned.

The script suite passed 510 tests. All 44 MariaDB checks passed, including audited reopening, expired download access after restart and loss of the writer connection. Codex operated both demo roles. The scoped Project Manager helper was unavailable on DELL. Independent review and original runtime acceptance remain pending.

## SEC-029 through SEC-033 verification on 21 December 2026

Codex implemented and tested each checkpoint in sequence in the DELL in-app browser using fictional records. The DELL preview was restarted between each write and recovery check.

1. An offline drill showed the backup instructions. Retry produced SOS-1001. Its 17:34:03 SAST receipt survived restart. The drill escalated at 17:34:33 and kept the operator acknowledgement and supervisor outcome. Company B showed no matching drill.
2. Operator 1 claimed and acknowledged ALT-A-002. Supervisor A reassigned it with a reason. The original owner lost the action controls and Operator 2 acknowledged it. Version 5 retained both acknowledgements.
3. Responder 01 resumed RSP-A-001 en route after restart and marked arrival and resolution. The timeline retained five stages and timestamps. The company B responder saw no assignment.
4. A simulated lost confirmation showed Unconfirmed. Retrying returned the original MSG-A-001. The guard saw delivery and recorded RAD-A-002. Both survived restart. Company B saw no radio entry from A.
5. While disconnected, the feed stayed frozen. Reconnect recovered one event. After restart, DEMO-1-1 remained event 12 and older history loaded back to event 1. Switching companies showed only Westgate records.

All 510 existing script tests passed. Two new deadline and failed-commit tests passed separately. All 49 isolated MariaDB checks passed, including connection loss. Codex operated the demo roles. The scoped Project Manager helper was unavailable on DELL. Independent review and original runtime acceptance remain pending.

## SEC-034 through SEC-038 verification on 21 December 2026

Codex extended the existing MariaDB implementation on DELL and used the in-app browser in sequence. Each checkpoint included a preview restart and a new simulated sign-in. Only fictional records were used.

1. INS-A-1-001 scored 67%. A manager could verify the finding only after the supervisor reported the fix. Evidence references and six history entries survived restart. Company B could not see the inspection.
2. VIS-A-1-main-001 retained five steps through exit. The closed contractor alias and vehicle were hidden from Guard A. The North supervisor saw the authorized details, Maintenance and Main gate.
3. EQ-A-101 was issued to Guard 11, accepted, signed back and inspected by Logistics A. The recovered radio showed Returned and four dated simulated signatures.
4. DEMO-101 moved from Service due to Active, then Off service on failure and Active on reinspection. Both photo references and the service limits survived restart. The South officer saw only South vehicles.
5. TR-A-001 recovered a pending Atlas simulator delivery. Reading 3dafa3fb retained source time 18:12:54 SAST and first receipt time 18:13:56. The duplicate and older point left the latest position unchanged. The map switched to Stale at five minutes. After completion and restart, the map showed Archived and DEMO-101 was available again.

All 49 isolated MariaDB checks passed, including refusal of reads on loss of the writer. The full script run passed 512 tests before the final receipt adjustment and new fixture tests. The final focused run passed 73 tests across these five modules, including five new cases for inconsistent recovery data.

The initial equipment test stalled when the holder comparison omitted the roster prefix. Correcting the mapping restored the signed workflow. An inspection test then exposed an exact-case comparison on replay. New receipts retain the original UUID spelling and comparisons accept either case. The first focused run passed 72 of 73 before that comparison was fixed. A browser reload during preview startup showed Trips unavailable. Signing in again after startup recovered the saved trip.

Codex operated the simulated roles. The scoped Project Manager helper was unavailable on DELL. Independent review and original runtime acceptance remain pending.

## SEC-039 through SEC-043 verification on 21 December 2026

Codex implemented and tested the changes locally on DELL. Each checkpoint used the in-app browser, a restart of the MariaDB-backed preview and a fresh simulated sign-in before moving on. The database service stayed running.

1. SEC-039 recovered approved leave LV-A-N001 for 22 December. Northbank retained Guard 11 and Guard 13 with one of two available. Approval required review of the staffing impact.
2. SEC-040 recovered report 908dcf45 for Client A. Coverage was 13 of 14, with a gap on Wednesday night. Client B saw Westgate Logistics instead. A revoked profile lost access.
3. SEC-041 generated and reused dbb1b79c with 10 rows across two periods. The browser verified and downloaded the CSV. After restart the same report showed three of five positions filled and two of two in the previous period.
4. SEC-042 recovered NT-001-1aeb16e8 after loss of the simulated acceptance response and a restart. Credit fell from R12.00 to R11.65 once. A follow-up push outage retained quota, then a retry on NT-002-f86d3d89 consumed one message. Both confirmed deliveries survived another restart with R11.65 and 23 messages remaining.
5. SEC-043 replaced expired QR-01B4F839 at North perimeter 01. Guard A saw a valid replacement QR-C73D6F01, an unknown rejection and a revoked rejection. All eight admin history entries including setup survived restart.

All 523 script tests and 49 isolated MariaDB checks passed. The first run with the new SMS recovery test passed 11 of 12 because the test expected a return value from a callback-based handler. Capturing its response in the callback fixed the test and all 12 passed.

The profiles, recipients, charges and QR credentials are fictional. Codex operated all demo roles. The scoped Project Manager helper was unavailable on DELL. Independent review and original runtime acceptance remain pending.

## SEC-044 through SEC-048 verification on 21 December 2026

Codex implemented and tested the changes locally on DELL. Each checkpoint used the in-app browser on port 53400, a restart of the preview application and fresh sign-in before moving on. MariaDB remained running.

1. **SEC-044** — Northbank Exchange charge CHG-201 remained unverified after the simulated response loss. Finance looked up INV-201-20261215 and reconciled it without sending a second invoice.
2. **SEC-045** — The Core browser return remained inactive through restart. A simulated invalid signature was rejected. A verified mock callback activated the term. Repeating it and restarting preserved the end time of 20 January 2027 at 20:28:11 SAST.
3. **SEC-046** — The Northbank five-second reading expired while the app restarted. Demo Atlas hid the overlay. The provider outage showed a cached map and site after reload.
4. **SEC-047** — Guard A recovered the lost receipt for event 1 on the same browser after restart. The device time stayed at 20:31:18 SAST. Supervisor A retained one conflict as evidence. Reload showed zero applied and zero awaiting review.
5. **SEC-048** — Westgate Logistics refused samples before permission and after withdrawal. One permitted sample kept its 22 December 20:34:16 SAST expiry through restart. Advancing Company B by 24 hours removed one sample. After another restart, zero remained, both refusals and the purge were visible, and Company A still had its prior attendance sample.

All 528 backend script tests and 49 isolated MariaDB checks passed on the final run. The checks include replay with a case-changed UUID, conflicting payloads, cross-company denials and connection loss. The first billing automation wait expected Ready immediately after approval and timed out. The screen showed Charge approved. Subsequent checks used the visible saved outcome.

Only simulated data, providers and identities were used. Codex operated the test profiles. Independent review, scoped Project Manager verification and original runtime acceptance remain pending. The scoped helper was unavailable on DELL.

## SEC-049, SEC-050 and site integration verification on 21 December 2026

Codex implemented these changes on DELL and exercised each checkpoint in the in-app browser on port 53400. Preview restarts ended the demo sessions. MariaDB stayed running.

1. **SLA rules** saved and reviewed incident v1. After restart the previous-shift warning replaced the activation button. A fresh simulation created v2 using the site desk.
2. **Release readiness** saved five passing synthetic checks on Run 01. After restart Operations resumed at step two. Codex completed the rehearsal, switched to the simulated reviewer, forwarded the result and recorded a hold for unsigned criteria. The result and hold survived a further restart.
3. **Incident desk** linked INC-1002 to incident v2. Timely triage satisfied that case. INC-1003 escalated at the simulated deadline. Its deadline and owner survived restart. Late triage kept the escalation open until Operator 1 acknowledged it. The report and SLA journals commit separately. Startup reconciles saved reports against restored cases. The isolated database tests also exercised rerouting and suppressed a duplicate reminder.
4. **Shift handover** listed both INC-1003 and SLA-INC-1003 while the escalation was open. Acknowledgement removed only the SLA task. The triaged incident, occurrence book and outstanding patrol remained after restart.
5. **Overview** showed three active Northbank reports, zero awaiting triage and one outstanding patrol task. Westgate showed zero open reports and its own patrol. The first return from the desk retained the old overview selection. After the fix, switching in either direction updated the site. The case and inbox links opened the expected profiles. The sample section expanded and collapsed.

To repeat the incident test, use **Log incident** at Northbank with a fictional low-severity report. Open **SLA rules** and look for the new ID under **Escalation inbox**. Triage from its link before the deadline, then refresh the inbox to see **Satisfied**. A separate report can be used with **Jump to next deadline** to test escalation. This advances the site's shared demo clock.

The first focused SLA run passed 11 of 12 tests. The new standalone fixture lacked a shift ID and report timestamps. After correcting it, all 12 passed. All 11 readiness tests and eight handover tests passed. The complete backend suite passed 530 of 530 tests and the isolated MariaDB suite passed 50 of 50 checks, including connection loss. The final profile selection fix was retested in the in-app browser.

These are local synthetic results. The role switches were performed by Codex. A distinct independent review, live Project Manager verification and original runtime acceptance remain pending. The scoped helper was unavailable on DELL. No PM status changed. Real provider connections, owner-signed criteria, database disaster recovery and host failover remain outside this evidence.
