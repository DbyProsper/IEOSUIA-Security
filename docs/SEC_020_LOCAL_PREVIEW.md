# SEC-020 · Patrol routes and checkpoint setup

Codex implemented and tested this local preview on DELL on 19 December 2026. [SEC-020](PROJECT_FEATURE_INVENTORY.md#sec-020-patrol-routes-and-checkpoint-setup) follows SEC-009. The original acceptance criterion is

> Ordered checkpoints belong to one site and routes preserve effective versions when changed

## Test on DELL

Open [Patrol routes](http://127.0.0.1:53365/#routes) using **Operations manager · A**. Northbank Exchange starts with **North perimeter** v1. PAT-001 has recorded four of six checkpoints.

1. Choose **Revise route**. Under **Checkpoint order**, move **5 Service gate** down one place. Select a pin or a checkpoint to change its instructions. Click a free position on the simulated plan to move the selected pin, or enter the X and Y values. Choose **Save draft**.
2. Switch **Demo profile** to **Supervisor · A**. Verify that Courtyard now comes before Service gate. Choose **Approve version**.
3. Switch back to **Operations manager · A** and choose **Make effective**. Check **Version history** for the approval and changeover.
4. Choose **View patrol v1**. PAT-001 should still show four of six recorded, with Service gate fifth. **Shift patrols →** opens the register. Open North perimeter to confirm the assigned version. Return using **Manage patrol routes →**.

To create a separate route, use **+ New route**, name it and give every checkpoint a label and instructions. Add a second checkpoint and try reusing the first label before correcting it. Save before leaving the editor. After approval and publication, expand **Retire route** to end future use with a reason.

To recreate this demo after shutdown, run the following from the repository root. Restarting resets all synthetic records on this port.

```powershell
node -e "import('./backend/scripts/operations-preview.mjs').then(m=>m.startOperationsPreview(53365))"
```

## Scope and decisions

- The preview uses operations managers for drafting, discarding, publishing and retiring routes. Supervisors approve drafts. These selectable demo profiles simulate role separation.
- The local `/api/preview/operations/patrol-routes` endpoint checks company, assigned site, role, active site for changes, shift, revision and command key. Checkpoints retain stable IDs across edits. A revision becomes effective on publication and ends the previous version. Retirement preserves history and existing assignments.
- The demo allows 1–16 checkpoints with unique labels and positions on a simulated 0–100 grid, 20 routes per site and 100 recorded changes per route. There are no live maps or location requests.
- Existing demo patrols start with fixture counts. Subsequent recorded stops reference the assigned route, version, checkpoint ID and sequence. This preview covers route setup and existing patrols. Scheduling new runs, QR/NFC verification, durable storage, production authentication and original runtime acceptance remain outstanding.

## Verification and review

All seven tests passed with `node --test backend/scripts/patrol-routes-preview.test.mjs`. They cover reordering mid-patrol, retirement, duplicate labels and positions, site and company mismatches, new routes and discarded drafts, competing commands, replay and revoked access. All 364 tests passed with `node --test backend/scripts/*.test.mjs`. Five JavaScript modules passed syntax checks.

In the in-app browser Codex confirmed that a duplicate label was refused without losing edits, then approved and published a reordered six-stop Warehouse circuit as Company B. PAT-002 retained its original five-stop v1 order and advanced from two to three recorded stops. A separate two-stop route was created, approved, published and retired with its reason retained. Checks exposed overlapping default pins, an older version selected when switching companies and narrow site selectors. After fixes, new stops had distinct defaults, each company opened its own effective route and the phone layout showed the full site name. Phone and desktop widths showed no page overflow. Company A was left unchanged.

The scoped PM helper was unavailable on DELL. The 11 December snapshot lists SEC-020 and SEC-020-SPEC, SEC-020-DATA, SEC-020-PERM, SEC-020-CORE, SEC-020-API, SEC-020-WEB, SEC-020-E2E and SEC-020-OPS as PROPOSED v1. Live status is unverified. No PM records changed. Codex exercised both demo roles. Independent review and formal acceptance remain pending.
