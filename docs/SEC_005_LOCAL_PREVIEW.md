# SEC-005 · Tenant settings and feature flags

Codex implemented and tested this synthetic web preview on DELL on 16 December 2026. The scoped Project Manager helper was unavailable here. The 11 December snapshot lists SEC-005 and its nine tasks as PROPOSED v1. Live status is unverified. No PM records changed. Independent review and owner acceptance remain pending.

[SEC-005](PROJECT_FEATURE_INVENTORY.md#sec-005-tenant-settings-and-feature-flags) is a high-risk F0 Platform requirement with SEC-003 as a prerequisite. The source acceptance criterion remains open.

> Company settings apply only to that company; unsafe features default disabled and changes are auditable

## Test on DELL

Open [Company settings](http://127.0.0.1:53346/#settings) below Analytics. To start a fresh instance from the repository root, run `node backend/scripts/operations-preview.mjs` and open [the default preview](http://127.0.0.1:53309/#settings) if port 53309 is free.

1. As **Company owner · A**, enter **North Operations**, set **Coverage target** to **100**, turn **Coverage notices** on and **CSV exports** off. Choose **Save changes**.
2. Expand version 2 in **Change history**. Check the profile, time, request ID and before and after values.
3. Select **View report in Analytics**. The default report shows 41 of 42 shifts covered, or 97.6%, below the new target. The heading changes and CSV export is unavailable.
4. Return to **Company settings** and select **Company admin · A**. The export switch and row limit are locked. Try editing the heading and choosing **Discard**.
5. Select **Company owner · B**. Expect the original heading, a 95% target, enabled exports and empty history. Set **Row limit per export** to **25** and save. The 88-row report remains visible in Analytics with an export limit notice.
6. For a stale save, open settings in two tabs for the same company. Save a change in one and try saving another in the second. Refresh the second tab to see the accepted change. Restarting the server clears both companies.

## Scope and decisions

- The preview uses the existing SEC-005 evaluator. The two demo companies explicitly retain their SEC-041 CSV access. Unknown flags, live tracking, dispatch and external messaging stay off. Coverage notices appear only in internal Analytics.
- Both company roles can edit a 1–48 character heading, a whole-number target from 1 to 100% and the notice switch. Only owners can edit CSV access and the 1–2,000 row limit across both periods. These bounds and role choices are preview assumptions. Owners see their SEC-045 simulated plan and access state. Billing actions remain in the subscription drill.
- GET and POST at `/api/preview/operations/settings` use synthetic profiles. Saves require a matching company, shift, version and UUID idempotency key. The server holds up to 100 changes per company in memory. It checks the current policy when serving report rows and exports. Saving settings invalidates old report snapshots for that company. The client portal is separate.

## Verification

All 232 backend script tests passed, including nine SEC-005 preview tests. Run `node --test backend/scripts/settings-preview.test.mjs` for the focused tests or `node --test backend/scripts/*.test.mjs` for the suite. The browser exercise covered both companies, saved settings, change history, disabled exports, a row limit, admin restrictions and the subscription shortcut. No horizontal page overflow was observed at 1440, 820 or 360 px.

Remaining work includes authenticated membership and permissions under SEC-003, durable company settings and audit history in MariaDB, verification during concurrent requests across service instances, the remaining company branding, operational and notification settings, and independent review against the live work order.
