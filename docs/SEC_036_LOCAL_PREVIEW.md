# SEC-036 equipment custody, issue and return

DELL, 15 December 2026. Codex implemented and tested the local SEC-036-WEB preview. Independent review remains pending. The scoped Project Manager helper was unavailable. The 11 December snapshot lists WEB as PROPOSED v1. Current PM status remains unverified and no workflow records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-036-equipment-custody-issue-and-return) and developer brief place SEC-036 in F4 Assets, high risk. The actors are logistics, guard and supervisor. Predecessors are SEC-011 and SEC-009. Original acceptance remains open.

> Asset assignment cannot overlap; loss/damage and return require dated trace

## Try the training shift

Open [Equipment custody](http://127.0.0.1:53330/#equipment). When the port is free, start a new shift with `node backend/scripts/equipment-demo.mjs` from the repository root. Restarting discards the shift. Each site's detail screen also links to its equipment register.

1. At Westgate Logistics, choose EQ-401. Sign as Logistics 01 and issue it to Guard 01. Use Switch to Guard 01, sign and accept. Choose Good and sign the return. Switch to Logistics 01, inspect as Good and receive the return. Check the four receipts and try a second loan to Relief guard 4.
2. For EQ-402, switch to Guard 01 and report damage with a reason. Sign the damaged return. A matching logistics inspection leaves the item Damaged and unavailable for issue.
3. EQ-403 already has a loss report. As Logistics 01, select its inspected condition and sign the recovery. Check that the loss remains in custody history.
4. EQ-404 has conflicting condition reports. Switch to Supervisor 01, select a final condition and resolve the dispute. Check that both earlier reports remain.
5. EQ-405 awaits a logistics inspection. Choose Damaged to create another dispute. Refresh to see changes saved in a different tab.

## Preview choices and limits

- Each site has five fictional unregulated items. Checkboxes simulate signatures. Changing a guard, condition or reason clears the signature. Switching sites selects a demo persona in the same role at the new site. A guard sees the latest loan only for items assigned to that guard. The site register retains prior loans for logistics and supervisors.
- Issue reserves the serial immediately. Only the named guard can accept. A signed return stays pending until logistics inspects it. A difference in reported conditions requires a supervisor decision. A lost item requires recovery. Only Available and Returned allow another issue. These intermediate states and role assignments are preview decisions.
- GET and POST under `/api/preview/operations/equipment/{siteNumber}` use a single in-memory process with a 100-event limit per item. Server timestamps, scoped actor checks, version comparisons and request keys protect the demo sequence. Replaying a request checks access again and returns its original receipt with the current register.
- Authenticated roles, legally valid signatures, approved custody policies, MariaDB concurrency and rollback, native mobile testing and independent acceptance remain outstanding.

## Verification

All 98 tests in `backend/scripts/*.test.mjs` passed, including eight SEC-036 tests covering concurrent issue, signatures, scope, revoked rights, reissue, recovery, damaged returns, dispute resolution and a lost response. JavaScript syntax checks passed.

In a separate temporary shift Codex exercised the round trip, keyboard acceptance, supervisor resolution and recovery across desktop, 820 px and 390 px layouts. The initial desktop history heading wrapped unnecessarily. After the layout fix and signature reset change, Codex verified the corrected heading, a cleared signature on recipient change and a second loan with the first loan preserved.
