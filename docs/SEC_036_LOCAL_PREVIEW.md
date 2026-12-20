# SEC-036 equipment custody, issue and return

## DELL checkpoint · 20 December 2026

Open [Equipment custody at Northbank Exchange](http://127.0.0.1:53381/#equipment/1). To start the preview from the repository root when the port is free, run `node backend/scripts/site-equipment-demo.mjs`. Use one local server. The first run sets up five fictional, unregulated items. Reloads and restarts retain their custody receipts.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-036-equipment-custody-issue-and-return) and developer brief connect this SEC-036-WEB checkpoint to SEC-011 staff profiles and SEC-009 sites. The original acceptance criterion remains open.

> Asset assignment cannot overlap; loss/damage and return require dated trace

### Test at Northbank Exchange

1. As **Logistics · A**, select the radio **EQ-A-101**. Choose Guard 12, check the signature box and issue it. Switch to Guard 12, sign and accept. Declare **Good** and sign the return. Switch to logistics, inspect as **Good** and receive the return. Check the four dated receipts. The radio can now be issued again.
2. Open the torch **EQ-A-102** as Guard 11. Report damage with a reason. Sign the damaged return and inspect as logistics. A matching damaged inspection keeps it out of circulation.
3. Filter by **Exceptions**. Record recovery of the lost tablet **EQ-A-103** as logistics. Check that its earlier loss reason and time remain.
4. Select the disputed vest **EQ-A-104**. Switch to **Supervisor · A · North**. Compare both signed condition reports and choose a final condition. Confirm that the original reports remain in the history.
5. **EQ-A-105** awaits inspection. Use **My actions** to see which items the current role can act on. Refresh to pick up changes saved in another tab.

### Local scope and decisions

- The register uses the active site and branch scopes at Northbank Exchange, Alder Business Park and Westgate Logistics. Logistics is a demo role for each company. Issue choices use eligible seeded staff with stable IDs. Guard access is limited to the latest loan assigned to that guard. Supervisors see site history and settle disputes. Identity and staffing fixtures reset when the demo server restarts.
- Issue reserves the serial. Only available or returned items can be issued. A signed return remains pending until inspection. Simulated signatures clear when the form selection changes. The browser remembers the role and selected serial per site during the demo shift.
- The equipment endpoint `/api/preview/operations/equipment/{siteNumber}` checks the current role and site on each request. Writes bind the company, one-based site number, shift, serial, version and request key. Repeating the same authorized command with its key and refreshed shift retrieves the original receipt. Site journals in `.local/sec036-drills.jsonl.equipment-*.jsonl` are limited to 4 MiB each. Each serial has 100 events with space reserved to finish a loan.
- This is a single-writer training preview. Production authentication, authorized equipment policies, legally valid signatures, MariaDB concurrency and rollback, native mobile testing and independent acceptance remain open. No regulated equipment or real custody actions are included.

### Verification on DELL

Codex implemented and tested this checkpoint. `node --test backend/scripts/*.test.mjs` passed 458 of 458, including all 14 equipment tests. Syntax checks passed. New coverage includes competing issues, restart and replay, suspended guard access, company and site separation, loss and recovery, disputed returns, loan visibility and journal damage.

In the in-app browser, Codex checked signature reset and required fields, guard acceptance at 375 px, return and reload, a conflicting inspection and supervisor resolution at Alder Business Park. The five receipts remain on EQ-A-201. At Westgate Logistics the recovered radio EQ-B-401 retains the loss report. Both radios ended in Returned. Northbank was left ready for testing. Independent review is pending. The configured scoped Project Manager helper was unavailable on DELL, so live workflow status remains unverified. No PM records changed.

## Earlier in-memory preview

DELL, 15 December 2026. Codex implemented and tested the local SEC-036-WEB preview. Independent review remains pending. The scoped Project Manager helper was unavailable. The 11 December snapshot lists WEB as PROPOSED v1. Current PM status remains unverified and no workflow records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-036-equipment-custody-issue-and-return) and developer brief place SEC-036 in F4 Assets, high risk. The actors are logistics, guard and supervisor. Predecessors are SEC-011 and SEC-009. Original acceptance remains open.

> Asset assignment cannot overlap; loss/damage and return require dated trace

### Try the training shift

Open [Equipment custody](http://127.0.0.1:53330/#equipment). When the port is free, start a new shift with `node backend/scripts/equipment-demo.mjs` from the repository root. Restarting discards the shift. Each site's detail screen also links to its equipment register.

1. At Westgate Logistics, choose EQ-401. Sign as Logistics 01 and issue it to Guard 01. Use Switch to Guard 01, sign and accept. Choose Good and sign the return. Switch to Logistics 01, inspect as Good and receive the return. Check the four receipts and try a second loan to Relief guard 4.
2. For EQ-402, switch to Guard 01 and report damage with a reason. Sign the damaged return. A matching logistics inspection leaves the item Damaged and unavailable for issue.
3. EQ-403 already has a loss report. As Logistics 01, select its inspected condition and sign the recovery. Check that the loss remains in custody history.
4. EQ-404 has conflicting condition reports. Switch to Supervisor 01, select a final condition and resolve the dispute. Check that both earlier reports remain.
5. EQ-405 awaits a logistics inspection. Choose Damaged to create another dispute. Refresh to see changes saved in a different tab.

### Preview choices and limits

- Each site has five fictional unregulated items. Checkboxes simulate signatures. Changing a guard, condition or reason clears the signature. Switching sites selects a demo persona in the same role at the new site. A guard sees the latest loan only for items assigned to that guard. The site register retains prior loans for logistics and supervisors.
- Issue reserves the serial immediately. Only the named guard can accept. A signed return stays pending until logistics inspects it. A difference in reported conditions requires a supervisor decision. A lost item requires recovery. Only Available and Returned allow another issue. These intermediate states and role assignments are preview decisions.
- GET and POST under `/api/preview/operations/equipment/{siteNumber}` use a single in-memory process with a 100-event limit per item. Server timestamps, scoped actor checks, version comparisons and request keys protect the demo sequence. Replaying a request checks access again and returns its original receipt with the current register.
- Authenticated roles, legally valid signatures, approved custody policies, MariaDB concurrency and rollback, native mobile testing and independent acceptance remain outstanding.

### Verification

All 98 tests in `backend/scripts/*.test.mjs` passed, including eight SEC-036 tests covering concurrent issue, signatures, scope, revoked rights, reissue, recovery, damaged returns, dispute resolution and a lost response. JavaScript syntax checks passed.

In a separate temporary shift Codex exercised the round trip, keyboard acceptance, supervisor resolution and recovery across desktop, 820 px and 390 px layouts. The initial desktop history heading wrapped unnecessarily. After the layout fix and signature reset change, Codex verified the corrected heading, a cleared signature on recipient change and a second loan with the first loan preserved.
