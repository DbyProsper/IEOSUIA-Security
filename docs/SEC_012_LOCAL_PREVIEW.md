# SEC-012 · Licences, training and document expiries

Codex implemented and tested this local F1 Workforce preview on DELL on 17 December 2026. [SEC-012](PROJECT_FEATURE_INVENTORY.md#sec-012-licences-training-and-document-expiries) depends on SEC-011 and SEC-006. The original acceptance criterion remains open.

> Expiry alerts run on effective dates and expired required credentials block assignment under company policy

## Test on DELL

Open [Licences & training](http://127.0.0.1:53357/#certifications) in the in-app browser. Use fictional details only. If the preview has stopped, restart it from the repository root. This resets server data, including the register and audit history. Older preview ports have separate data.

```powershell
node -e "import('./backend/scripts/operations-preview.mjs').then(m=>m.startOperationsPreview(53357))"
```

1. As **HR · A**, select **Expiry alerts** and **Guard 12**. The guard is active with an expired licence. **Guard profile →** shows a blocked shift check and eligible device check. Return via **Licences & training →**.
2. Under **Guard licence**, choose **Renew** and **Submit for review**. The expired licence still blocks a new shift. Pending evidence alone does not grant eligibility.
3. Switch to **Supervisor · A · North**, select Guard 12 and **Verify** the renewal. Add fictional verification notes and **Confirm verification**. Check the shift and expand **Register history**. A rejection leaves the prior licence in force.
4. Select Guard 13. Safety training expires at the end of the server start date. On that date check **16:00 – 00:00** and **18:00 – 06:00**. The earlier shift passes. The overnight shift is blocked because it extends beyond the last valid day.
5. Switch to **HR · B**. Guard 31 has an expired optional training record. Check that the licence still allows a shift. Revoke the licence with a demo reason to see the required credential block. Refresh to re-read the register.

## Preview choices

- HR submits a server-issued sample tied to company, guard, category, revision and dates. HR can revoke verified evidence. A supervisor can verify or reject pending evidence for their branch. Verification replaces the current record and preserves the previous snapshot. A staff change invalidates a stale review. Terminated staff retain history. No override is offered.
- Company A requires a guard licence and safety training. Company B requires a licence only. First aid is optional in both. These are fictional policies. Newly added guards start without verified credentials. The SEC-011 document checkbox alone cannot clear the shift check.
- Dates use SAST and include the last valid day. Samples start today and expire 365 days later. Shift checks cover today through 365 days ahead. A shift ending exactly at midnight excludes that next day. The register list and Guard Profiles use today's day shift. The detailed result uses the selected shift. No assignment is created.
- The local SEC-006 timer also checks the register on SAST date changes. Reads catch up if the timer has not run. In-app reminders begin 30 days before the last valid day and expired alerts begin the day after it. Each active alert is keyed by company, guard, credential, source and stage. Refresh to see changes in an open tab. Filter counts are guards. Workforce alerts stay separate from dispatch and SMS jobs.
- `/api/preview/operations/certifications` uses scoped demo actors, UUID request keys, versions, and timestamped receipts. After 100 history entries per guard only revocation can add entries. Refresh and inspect history after an uncertain response. No files, real identity verification, external delivery, persistent storage or native app are involved.

## Verification and remaining gates

All nine focused tests and all 289 backend script tests passed. Changed JavaScript modules passed syntax checks. Run `node --test backend/scripts/certifications-preview.test.mjs` or `node --test backend/scripts/*.test.mjs`. Cases include branch and company isolation, role revocation, forged and mismatched samples, conflicting decisions, stale replay, termination, required versus optional expiries, SAST rollover and duplicate reminders.

Codex exercised Guard 13's midnight and overnight checks, Guard 12's round trip to Guard Profiles, Guard 23's sample renewal and South supervisor verification, the B advisory expiry and desktop filtering in the in-app browser. A browser test initially targeted a hidden desktop label at a narrow width. Selecting the visible heading confirmed Guard 31. The header originally displayed day eligibility next to an overnight denial. It now shows employment state. The overnight result and staff denial reason were rechecked. Guard 12's renewal is open and unsubmitted in the handoff tab.

The private Project Manager helper was unavailable on DELL. The 11 December snapshot lists SEC-012 and SEC-012-SPEC, SEC-012-DATA, SEC-012-PERM, SEC-012-CORE, SEC-012-API, SEC-012-WEB, SEC-012-MOB, SEC-012-E2E and SEC-012-OPS as PROPOSED v1. Current PM state is unverified and no PM records changed. Switching demo actors exercises workflow controls. Independent review and formal acceptance remain pending.

Open work includes approved policies, authenticated actor scopes, private file validation and custody, durable MariaDB audit and alert delivery with recovery, assignment-time enforcement in scheduling, mobile integration, automated browser coverage and operational sign-off.
