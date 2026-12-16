# SEC-048 · Location consent, retention and lawful access policy

DELL, 16 December 2026. Codex implemented and tested this web preview. Independent reviewer and formal acceptance pending. The scoped Project Manager helper was absent on DELL. The 11 December snapshot lists SEC-048 and all nine tasks as PROPOSED v1. No live status verified or PM record changed.

[SEC-048](PROJECT_FEATURE_INVENTORY.md#sec-048-location-consent-retention-and-lawful-access-policy) belongs to F5 Privacy, critical risk. SEC-010 and SEC-004 remain prerequisites for acceptance.

> Tracking follows authorized duty policy with visible notices, retention limits and access audit

## Test on DELL

Open [Location privacy](http://127.0.0.1:53343/#privacy) below Offline queue. To launch a fresh instance from the repository root when port 53309 is free, run `node backend/scripts/operations-preview.mjs` and open [the default preview](http://127.0.0.1:53309/#privacy).

1. In **Guard · A**, read the notice and select **Test location sample**. Expect a refusal in the access history. If duty has already ended, use **Company admin · A** and **Assign next duty** before continuing.
2. Select **Allow for this duty**, then **Test location sample**. Check the count and expiry. Select **Withdraw consent** and test again. One sample remains. Use **Download my data (JSON)** to see your data subject access response.
3. In **Auditor · A**, select **Duty compliance review** and **Export samples (JSON)**. Check the receipt. Switch to **Guard · B** to verify the separate site and history.
4. In **Company admin · A**, block auditor export and apply the policy. Confirm the auditor has no export action. Restoring export access keeps the old sample ineligible. The guard needs to agree to the new notice for new samples.
5. With the default 24-hour retention, select **Advance 24 hours**. Check for zero retained samples, an expiry receipt and the existing history. Return to **Guard · A** and test a sample while off duty. A new duty starts with sharing off.

## Preview scope and assumptions

- The three profiles follow the source actor list. Each company has one assigned site and one simulated guard. Supervisor access remains off pending explicit authority. No location permission, real GPS, background tracking, operational shift changes or live services are involved.
- This demo models a preassigned eight-hour duty, voluntary opt-in per duty and notice, and 24-hour or seven-day retention. These are examples. The owner and qualified advisers must decide lawful basis, access, revocation, exceptions, holds, retention, purge and statutory requirements before real use. Withdrawal blocks future samples. The demo retains earlier records to their deadlines. Existing limits can only tighten. No override is accepted.
- The local Node handler uses `GET` and `POST` at `/api/preview/operations/location-policy`. A demo actor header selects a fixture. A command carries the shift ID, site, version, operation and a UUID idempotency key in the header. The server checks role, scope and state. It rejects stale versions, and repeat keys return the original receipt without disclosing a file twice. Check history after an interrupted request. Request a new audited copy if a file was lost.
- The summary shows counts and the latest 30 decisions. Only an explicit personal request or purpose-bound auditor export returns synthetic zone, accuracy and time fields. File times use Unix milliseconds. Downloaded copies are outside the server's retention controls. Only the requesting company's demo clock advances. Expired samples are removed on the next scoped request before disclosure. The open page schedules a refresh at the next deadline. The in-memory log records changes and scoped decisions without sample payloads. Restart clears all demo data.
- Remaining work includes approved policy and legal review, authenticated staff and duty bindings, SEC-010 site validation, SEC-004 protected audit and holds, durable MariaDB transactions, scheduled purge and recovery checks, production API contracts, native Flutter permission and offline flows, and independent acceptance.

## Evidence

Run `node --test backend/scripts/privacy-preview.test.mjs` for the feature or `node --test backend/scripts/*.test.mjs` for the suite. All 204 tests passed including nine SEC-048 tests. Five changed scripts passed syntax checks. Browser checks at 1440, 820 and 360 px covered keyboard activation and status focus, refusal, consent and withdrawal, separate company profiles, both JSON download events, export blocking, expiry and off-duty refusal. A follow-up test verified that restoring auditor access excluded a previously restricted sample. The phone navigation height was reduced so the sharing status is visible on initial load.
