# SEC-026 incident assignment preview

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
