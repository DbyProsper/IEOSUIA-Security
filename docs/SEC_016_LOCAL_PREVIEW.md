# SEC-016 · Shift swaps and replacement approvals

Codex implemented and tested this local F2 Workforce preview on DELL on 17 December 2026. [SEC-016](PROJECT_FEATURE_INVENTORY.md#sec-016-shift-swaps-and-replacement-approvals) depends on [SEC-015](SEC_015_LOCAL_PREVIEW.md). The original acceptance criterion is unchanged.

> Swap moves one assignment atomically after authorized approval; no uncovered post appears silently

## Test on DELL

Open [Shift swaps](http://127.0.0.1:53361/#swaps). Use the same port throughout. The running preview has Friday 18 December at Alder Business Park ready for testing. Saturday shows a completed reversal in History.

1. Select **Guard 21 · A · My shifts**. On Friday's Service gate card, keep Guard 23, enter a fictional reason and choose **Request cover**. Guard 21 stays assigned. The requester can still cancel.
2. Select **Operations manager · A**. Check **Pending** for Guard 21 → Guard 23 and coverage of 2 / 2 before and after. Enter a decision reason and choose **Approve replacement**. **Deny request** would leave the roster unchanged.
3. Inspect **History** and **Request history**. Follow the site link to check both posts and the published versions. In **Shift schedule**, Guard 23 sees the new shift and Guard 21 sees a withdrawal.
4. To reverse, select the manager in **Shift swaps** and open **History → Cancel applied swap**. Review coverage, give a cancellation reason and choose **Restore original guard**. Reversal publishes a new version when safe.

### Recreate the fixture after a restart

The local preview uses synthetic in-memory data. Once the previous instance stops, start it from the repository root.

```powershell
node -e "import('./backend/scripts/operations-preview.mjs').then(m=>m.startOperationsPreview(53361))"
```

In **Licences & training**, choose **Supervisor · A · South**, Guard 21 and **Verify** for the pending sample safety training. Enter demo notes and confirm. In **Shift schedule**, choose **Operations manager · A** and **Alder Business Park**. Select a future date within the first week. Assign Guard 22 to Main gate and Guard 21 to Service gate. Propose and publish the roster. Switch to Guard 21 and follow **Shift swaps →**.

## Scope and decisions

- Each request moves one position to a different guard with the same post, hours and skill. A guard can request their own shift. A site supervisor can request for their team. Managers decide and cannot submit requests. Only the requester can withdraw a pending request. All commands require a reason. Use fictional text only.
- The manager sees site-wide coverage, remaining gaps and blocked decisions. Guards see their own requests and eligible choices. Changes use the SEC-015 book, including approved gap reasons, version history, notifications and linked company A leave records. The prior version stays available. No external messages are sent.
- Approval repeats scope, availability, credential, leave, overlap, staffing and coverage checks. The outgoing guard may need relief due to absence. Other assignments must be sound and the resulting gaps must match the approved publication. A newer publication supersedes outstanding requests for that site and date. An open revision blocks transfers. Planning closes at the first start on that site and date, in SAST.
- Approved and Applied are separate audit entries in a single synchronous in-memory update. Managers may cancel an applied swap by restoring an eligible original guard on the latest unchanged publication before cutoff. The preview allows 100 requests per site and date, subject to the schedule edit limit.
- GET `/api/preview/operations/shift-swaps` returns scoped offers and requests for the demo actor. POST takes `shiftId, org, id, version, op, target, reason` and an actor-bound `Idempotency-Key`. Use the offer's original assignment ID and replacement guard ID for `request`. Use the request ID and an empty target for `approve`, `deny`, `cancel` or `restore`. Refresh after conflicting edits or uncertain results.
- Demo profile selection simulates permissions. Production still requires authenticated roles, durable MariaDB transactions and rollback checks, real mobile integration, delivery evidence and original operational acceptance.

## Verification and review

Codex ran `node --test backend/scripts/swap-preview.test.mjs` and `node --test backend/scripts/*.test.mjs`. The initial focused run passed 7 of 8. A test sent an unnecessary leave impact acknowledgement for a guard who had already been replaced. SEC-039 rejected it with HTTP 400. The fixture now follows the returned impact. All 12 final focused tests and all 332 regression tests passed. Cases include competing approvals and cancellations, suspended actors, company and site boundaries, replay, stale rosters, self-approval, unavailable relief, overlapping shifts and preserving gaps.

Codex tested the two-day Alder setup through the in-app browser. Saturday's request stayed pending until a manager supplied a decision reason. Approval preserved both positions, recorded approval and application, and produced the new and withdrawn personal notices. Restoration produced v3 with the original guards. Friday stayed at v1.

The scoped PM helper was unavailable on DELL. The historical 11 December snapshot lists SEC-016 and SEC-016-SPEC, SEC-016-DATA, SEC-016-PERM, SEC-016-CORE, SEC-016-API, SEC-016-WEB, SEC-016-MOB, SEC-016-E2E and SEC-016-OPS as PROPOSED v1. Live workflow status is unverified. No PM records changed. Independent review and original acceptance remain pending.
