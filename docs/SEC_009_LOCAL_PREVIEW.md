# SEC-009 · Sites, buildings and guard posts

Codex implemented and tested this local preview on DELL on 17 December 2026. The scoped Project Manager helper is missing here. The 11 December snapshot lists SEC-009 and its eight tasks as PROPOSED v1. Current PM state is unverified. No PM records changed. Distinct independent review and formal acceptance remain pending.

[SEC-009](PROJECT_FEATURE_INVENTORY.md#sec-009-sites-buildings-and-guard-posts) is the F1 Operations feature following SEC-007. Its original acceptance criterion remains open.

> Every post belongs to an authorized site and site changes cannot orphan active assignments

## Test on DELL

Open [Guard posts](http://127.0.0.1:53355/#posts) in the Codex in-app browser. The local server also supports **Sites → Manage guard posts** and **View posts** on a shift site. A new instance started with `node backend/scripts/operations-preview.mjs` uses [the default port](http://127.0.0.1:53309/#posts). Use fictional data only. Each server has its own in-memory data. Restarting clears changes.

1. Choose **Company admin · A** and **Northbank Exchange**. Expand **Site contacts**. Main gate lists guards, patrol and visitor access references. Both gates show **In use** and omit move and suspension actions.
2. Choose **Add building**, enter **East wing** and save. Choose **+ Add post**, select **East wing**, name the post **Lobby**, enter **MAIN** and add instructions. Choose **Save draft**. The existing code should be refused. Change it to **EAST-01** and save again.
3. On **Lobby**, choose **Activate** and confirm. **Move** it to **Service block**. Suspend and archive it. Expand **Change history** to see the move and state changes. Refresh to check that the record stays archived.
4. Switch to **Operations manager · A**. Only Northbank and Alder should be visible. Switch to **Company admin · B** to see Westgate Logistics. Return to **Company admin · A**.
5. Use **+ New site** to create a fictional site for an active customer. Add a building and post. Open **Service contract** and switch to **Account manager · A** to draft terms for that site. A new contract can start tomorrow at the earliest. Activation stays unavailable until the approved start date. Use Northbank for same-day activation tests.

## Local decisions and limits

The preview uses `/api/preview/operations/posts` with demo profiles. Admins create sites and manage site state. Operations managers can add buildings and manage posts at their assigned sites. Moves stay within one site. Site-wide post codes are case insensitive and remain reserved after archive. The server checks company, profile, shift, site, building, version and request key. After an uncertain response use Refresh and check history before resubmitting. Limits per company are 30 sites, with up to 20 buildings, 40 posts and 100 changes per site.

The demo uses the SEC-007 customer directory for eligible service and escalation contacts and the SEC-008 register for contract dates. Site and post activation require an active customer and effective approved coverage. Existing shift sites retain their current gates even if coverage has lapsed. Site-level guard counts and unfinished patrols are attributed to the main gate for this demo. Both gates reference visitor access points. New sites appear in the contract register and stay outside the fixed shift, roster and map fixtures. Archiving a site requires archived posts and no open contract or proposal. Its contract record then becomes read only.

## Verification

All 264 script tests passed, including eight SEC-009 tests. Run `node --test backend/scripts/posts-preview.test.mjs` or `node --test backend/scripts/*.test.mjs`. Changed modules passed syntax checks. The tests cover company and site isolation, protected assignments, same-site moves, lifecycle and immutable snapshots, duplicate codes, stale requests, replay, customer eligibility, contract dates, archive restrictions and escaped rendering. HTTP checks returned 200 for the page, workspace script, posts module, stylesheet and shift data.

Codex queued the in-app preview. Selecting the tab and creating a fresh tab both reported local browser access unavailable for this chat. No other browser was used. Click-through and responsive layout checks are outstanding.

SEC-009-SPEC, SEC-009-DATA, SEC-009-PERM, SEC-009-CORE, SEC-009-API, SEC-009-WEB, SEC-009-E2E and SEC-009-OPS retain their original gates. Remaining work includes authenticated scope enforcement, persistent MariaDB ownership and assignment constraints, durable audit and replay, explicit post-level staffing, entrances and contact links, zone integration, versioned APIs, browser tests and rollback evidence.
