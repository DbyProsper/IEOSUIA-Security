# SEC-049 · Incident and patrol SLA automation

DELL, 16 December 2026. Codex implemented and tested this preview. Independent review and formal acceptance remain pending. The scoped Project Manager helper was absent on DELL. The 11 December snapshot lists SEC-049 and its eight tasks as PROPOSED v1. No live status verified or PM record changed.

[SEC-049](PROJECT_FEATURE_INVENTORY.md#sec-049-incident-and-patrol-sla-automation) belongs to F5 Operations, high risk. SEC-023 and SEC-026 remain prerequisites for acceptance.

> Every rule has version, trigger, dedupe, owner, override policy and dry-run evidence

## Test on DELL

For the persistent version, use the [DELL MariaDB guide](MARIADB_LOCAL_PREVIEW.md) and [open the saved workspace](http://127.0.0.1:53400/#sla). The steps below describe the earlier standalone fixture.

Open [SLA rules](http://127.0.0.1:53344/#sla) below Location privacy. From the repository root, `node backend/scripts/operations-preview.mjs` starts a fresh [default preview](http://127.0.0.1:53309/#sla) if port 53309 is free. Each instance has separate demo data.

1. As **Manager · A**, leave **Incident acknowledgement** selected. Use **Run dry test**. Check INC-001, the owner and the deadline. The inbox stays empty until activation. Choose **Mark reviewed**, then **Activate rule**.
2. In **Escalation inbox**, replay INC-001. Expect one case and a duplicate suppression entry in **Activity**. Under **On-call coverage**, take Operator 1 off call. The escalation stays visible.
3. Expand **Override owner**, choose **Owner unavailable** and reassign to Operator 2. Switch to **Operator 2 · A** and **Acknowledge escalation**. The original deadline stays in the receipt. The linked incident retains its own status.
4. Return to **Manager · A**, put Operator 1 back on call and select **Patrol completion**. Test, review and activate. For a watched PAT-002, use **Jump to next deadline** to see it escalate. If already overdue, it escalates on activation.
5. Try another version with a different grace period. Check **Rule versions** and the explicit replacement action. The original case keeps its deadline. Switching profiles clears unsaved edits.

## Scope and assumptions

- Two synthetic companies each have one site, one operations manager and two operators. Their rules use Westgate Logistics and Northbank Exchange in the existing demo shift. Profiles model roles in a shared fixture. Manager review is a simulated workflow step. It does not establish independent project approval.
- Example defaults are five minutes after incident intake or the scheduled patrol time, plus a 15-minute reminder cooldown. Patrol times use the SAST date when the preview started. New incidents use the site's demo time. Clock jumps affect only that company's SLA simulation.
- The Node handler at `/api/preview/operations/automation-rules` supports GET and POST. It checks demo actor, site, shift, version, allowed fields and idempotency key. Review and activation check the saved forecast against current source state and owner availability. Replacing an active rule applies to new cases. Each shift, site and source has one case.
- The server evaluates timers and source changes. An early acknowledgement or patrol completion satisfies a watched case. A late update leaves an escalation for the assigned on-call operator. Replay after cooldown records a reminder on the same case. No calls, dispatch, messages or external notifications occur.
- The page refreshes at known deadlines. Use **Refresh** for changes from another tab. Activity shows the latest 40 entries and the preview permits 100 versions per company. Restart clears all data.
- Production work includes approved thresholds and calendars, authenticated tenant and staff bindings, durable MariaDB storage and audit, reliable scheduling and recovery, integration contracts, operational delivery controls and independent acceptance.

## Evidence

All 214 backend script tests passed, including ten SEC-049 tests. Five scripts passed syntax checks. Run `node --test backend/scripts/sla-preview.test.mjs` for focused checks or `node --test backend/scripts/*.test.mjs` for the suite. Browser checks at 1440, 820 and 360 px covered dry runs, review and activation, duplicate suppression, off-call routing, operator acknowledgement and the patrol deadline. No horizontal page overflow was observed.
