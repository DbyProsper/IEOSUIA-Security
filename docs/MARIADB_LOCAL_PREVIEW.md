# DELL database checkpoint

Use [the MariaDB workspace](http://127.0.0.1:53400/#inspections) with fictional data. The header on the five connected screens says **MariaDB · local demo**. **Saved** appears after the server commits and the page checks the receipt. Hover over the badge to see the receipt ID. **Recovered** means the same request returned its earlier receipt. For **Unconfirmed**, refresh and check the history before entering a new request.

| Scope | First browser check | Follow-up check |
| --- | --- | --- |
| [SEC-034 Inspections](http://127.0.0.1:53400/#inspections) | Schedule a Northbank visit for today | Start inspection |
| [SEC-035 Visitor log](http://127.0.0.1:53400/#visitors) | Register a fictional guest for a meeting with demo consent | Record arrival |
| [SEC-036 Equipment](http://127.0.0.1:53400/#equipment) | Sign out the radio to Guard 11 | Switch to Guard 11 and sign for it |
| [SEC-037 Vehicles](http://127.0.0.1:53400/#vehicles) | Record service for DEMO-101 with higher mileage and a future date | Renew its licence |
| [SEC-038 Trips](http://127.0.0.1:53400/#trips) | Plan a manual depot trip for the serviced vehicle | Start the trip and check the reservation in Vehicles |

## Running locally

From the repository root in PowerShell 7, run `.\backend\scripts\mariadb-preview.ps1`. The launcher starts MariaDB on 127.0.0.1 port 53406 if necessary and runs the web app on port 53400. Only one app can hold the writer lock per database. The server runs locally with no Windows service or automatic startup at login. Stop the foreground web process with Ctrl+C. Use `.\backend\scripts\mariadb-preview.ps1 -StopDatabase` after closing both web processes if the database should also stop. Reload open tabs after restarting because the synthetic shift ID changes.

`-Check` serves separate test records on port 53401. With that test server closed, `-Test` runs the MariaDB integration checks against the check database. It adds synthetic history, deliberately disconnects its own writer and restarts the app. The normal demo register capacity limits apply to repeat runs. Neither option writes to the DELL workspace.

## First install on an empty local checkout

DELL is already initialized. Keep `.local/mariadb-preview` private and intact. Its keys use Windows protection tied to the current account. Copying the data folder alone cannot reproduce this setup. Never commit, share or print the keys.

1. Verify and extract the [MariaDB 11.4.14 portable Windows package](https://archive.mariadb.org/mariadb-11.4.14/winx64-packages/mariadb-11.4.14-winx64.zip) into `.local/mariadb-11.4.14-winx64`. Expected ZIP SHA-256 is `9d9b410eb7b65f6616f29d933d76ee90cf7af4ba179a2d437e0f09f5bf6650df`.
2. Verify and extract [Node 22.20.0](https://nodejs.org/dist/v22.20.0/node-v22.20.0-win-x64.zip) into `.local/node-v22.20.0-win-x64`. Expected ZIP SHA-256 is `bb819d6eb8f5bfda294bbc83a7e4ec6539da67c4233d54b0d655b9248b15e29d`. The launcher checks the executable digest.
3. Provide the locked backend dependencies including `mariadb@3.5.5`. DELL has only the connector dependency tree installed for this preview. A full development checkout can use `.local\node-v22.20.0-win-x64\npm.cmd ci --prefix backend --ignore-scripts --no-audit --no-fund` on an empty backend installation.
4. Run `.\backend\scripts\mariadb-preview.ps1 -Initialize` once. This creates isolated check and DELL databases from `backend/scripts/mariadb-preview.sql`. The launcher refuses an existing data directory or occupied port. If initialization fails, preserve the directory and inspect the error before proceeding.

## Storage and boundaries

Each InnoDB transaction advances one company and register version with a compare-and-set on its prior digest and inserts an event with the original command key, request ID, actor, UTC event time and payload. Site registers use a site scope. Fleet and trips use company scopes to preserve cross-branch moves and reservations. The existing API checks actor and branch access. The schema restricts inserts to configured streams. The web account cannot update or delete event rows. The local demo role picker does not authenticate a real operator.

On startup, replay verifies sequence, metadata, SHA-256 links, head and domain transitions. The app serializes register operations, checks the database lock and heads before reads, and publishes changes after commit. An ambiguous failure stops further register access until restart. No write falls back to files. Hash links detect accidental damage within the local trust boundary. A database administrator could still rewrite history. Each stream is limited to 4 MiB. There is no production retention, failover or backup certification.

The original standalone exercises remain separate. SEC-037 and SEC-038 already had different fleet histories, so this workspace starts with a fresh fleet. It does not merge older JSONL files. Other screens keep their existing in-memory or file behavior, including staffing and site fixtures. Restoring a register does not restore changes made to those fixtures. To roll back the preview, stop the database-backed web app and use the original standalone launchers. Preserve both databases for recovery. There is no reverse export or destructive down migration.

## Local evidence · 21 December 2026

Codex implemented and tested the preview on DELL. The five first checks used separate application restarts, including one full database restart. The second five used reloads. The in-app browser showed the saved actions and the vehicle reservation. Tests used the separate check database. No real visitors, guards, provider calls or dispatches were involved.

Setup first stopped on a hostname account ignored by the loopback server. Provisioning now selects local accounts. A background Windows PowerShell module import failed and PowerShell 7 worked. An initial inspection save was unconfirmed due to the idle connection timeout. No inspection event was written. The corrected connection uses a heartbeat and bounded queries. A repeat visitor test hit the existing open-guest conflict and now checks the prior receipt. An early probe during database restart saw connection refusal before the listener became ready. The subsequent browser and database readbacks succeeded.

Node 22.20.0 passed 502 existing script tests and eight MariaDB integration checks. The checks covered the writer lease, web grants, tenant isolation, duplicate commands, rollback, concurrent edits, recovery of receipts, reservations, and loss of the database connection. On the 624 px in-app screen the SOS shortcut initially hid the storage badge. After adjusting the narrow layout, all five clean DELL screens showed their database label and original fixture state.

The live scoped Project Manager helper was unavailable here. Independent review and original runtime acceptance remain pending. This checkpoint integrates the existing local Node preview. It does not mark the production NestJS modules or source acceptance criteria complete.
