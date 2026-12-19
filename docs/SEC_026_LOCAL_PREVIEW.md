# SEC-026 incident management

## Site incidents on DELL, 19 December 2026

This local checkpoint follows [SEC-026](PROJECT_FEATURE_INVENTORY.md#sec-026-incident-reporting-and-categorization) and the incident lifecycle in the [developer brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md). Codex implemented and tested the preview. The scoped PM helper was unavailable on DELL. The 11 December planning snapshot cannot confirm live status. No PM records changed. Independent review and runtime acceptance remain pending.

### Try the workflow

Run `node backend/scripts/incident-desk-demo.mjs` and open the [Northbank door alarm](http://127.0.0.1:53371/#incidents/INC-1001). The server starts with two Northbank cases and one Westgate case. Use fictional details only. A reload retains changes while restarting the demo resets them.

1. Use **Operator · A**. Select **Triage incident**, enter an assessment and submit. Assign the case to **Operator · A** with a reason.
2. Optionally change severity or select **Escalate emergency**. A Critical report or escalation creates one linked simulated control room alert. The alert has its own acknowledgment. There is no dispatch.
3. Start the investigation. Attach and confirm the demo timeline, then record the resolution. Check that the case stays on the site handover until closure.
4. Switch to **Supervisor · A**, review the timeline and resolution, choose **Close incident**, enter the reason and check the witness box. Refresh and inspect the status history.

### Scope and checks

- The site register uses `/api/preview/operations/site-incidents`. It checks demo actor, organization, site and shift, with duty and device checks for guards. The server records the case reference, timestamp, actor, changes to status, severity and assignment, reasons and request reference. It rejects unsupported fields including client-supplied time and GPS.
- Preview policy allows desk operators and supervisors to triage and assign or reassign a site operator or guard before investigation. Only the assignee can investigate, attach the timeline and resolve. A different supervisor must witness closure. Critical severity stays in effect after escalation.
- The timeline is a server-generated example with a SHA-256 digest. Real evidence custody under SEC-027, authenticated identities and durable database records remain outstanding. Switching demo roles exercises workflow rules only. The older board, activity, reports and control room examples still use the earlier sample cases. Private site narratives stay out of the shared operations snapshot.
- All five incident desk tests passed. The full `node --test backend/scripts/*.test.mjs` run passed 406 tests with no failures or skips. Checks included unauthorized transitions, wrong site, fabricated fields, replay, concurrent saves, escalation and handover changes.
- In the in-app browser, Codex checked desktop and phone-width layouts, logged INC-1004, changed severity, triaged, assigned and escalated it, verified ALT-003 and the handover, then investigated, attached the timeline and resolved. Closure required the supervisor confirmation and survived reload at version 9. Site switching separated the registers and an off-duty guard was denied access. Two tabs edited INC-1005 at version 1. The stale save was blocked and refresh showed only the accepted triage at version 2.

## Earlier incident assignment preview

DELL, 14 December 2026. Codex implemented and tested this checkpoint in the local Security interface chat. The configured Project Manager helper was absent on DELL. Live status was unavailable, no PM record changed and no independent review took place.

## Scope

[SEC-026](PROJECT_FEATURE_INVENTORY.md#sec-026-incident-reporting-and-categorization) requires incident timestamps, severity, actors and assignment to be preserved and forbidden transitions rejected. The [master brief](../IEOSUIA_Security_Developer_Handover/IEOSUIA_SECURITY_MASTER_DEVELOPER_BRIEF.md) covers case details and history. This checkpoint exercises part of SEC-026-WEB and SEC-026-API using the local demo.

The preview uses the existing priority field for severity and Operations desk (demo) as the acting operator. Acknowledgment makes assignment available. The operator selects a guard or supervisor eligible for the site and supplies a reason. Assigning an acknowledged case marks it Assigned. Reassigning during review keeps it In review. Resolution retains the last assignee. Existing review and resolution shortcuts for acknowledged cases remain available. These are local interface choices pending an approved transition matrix.

The server records the prior and new assignee, status change, priority, reason, actor and time. It uses the shift, case, history position and command details to distinguish a retry from a conflicting edit. INC-003 starts with Guard 01 as sample data. The SEC-025 briefing includes the assigned name, keeping the assignment reason in case history and incident activity. Reassigning to someone else after outgoing acknowledgment requires another review and preserves the prior receipt.

## Checks

- Syntax checks passed for the workspace script, shared examples and Node preview server. All 33 tests passed with `node --test backend/scripts/operations-preview.test.mjs`. Four additional cases cover attribution and lifecycle, denied assignments, competing saves and retries, and changes to both site and all-sites handovers.
- In a separate demo shift, Guard 01 was assigned to INC-001 and then replaced by Supervisor 01 during review. Reload retained both events. The assignee filter returned only INC-001, activity showed both changes, and Westgate's outgoing checklist showed the new assignee.
- Checked the desktop log, phone-width board and assignment dialog, and tablet-width form. After acknowledgment keyboard focus initially fell back to the page. After the fix, Enter opened assignment and focused the staff selector. Central Arcade offered Guard 02 and the supervisors. A whitespace-only reason returned focus to Reason. Submitting a valid reason with Enter recorded the assignment.

## Remaining work

SEC-009 and SEC-003 remain prerequisites. The local demo uses simulated identities and in-memory records. Real user authorization, cross-company isolation, durable MariaDB transactions, the full transition and evidence rules, device testing and independent acceptance remain outstanding. Restarting the preview server clears demo changes.
