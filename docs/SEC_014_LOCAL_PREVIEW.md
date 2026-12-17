# SEC-014 · Post staffing requirements and roster templates

Codex implemented and tested this local F2 Workforce preview on DELL on 17 December 2026. [SEC-014](PROJECT_FEATURE_INVENTORY.md#sec-014-post-staffing-requirements-and-roster-templates) depends on SEC-009 and SEC-011. The original acceptance criterion is unchanged.

> Coverage requirements specify post, skill, date and minimum guards; infeasible plans surface shortages

## Test on DELL

Open [Post staffing](http://127.0.0.1:53359/#staffing) in the in-app browser. The preview uses synthetic data in memory. Restarting creates a fresh demo shift. From the repository root, start it after the previous instance stops.

```powershell
node -e "import('./backend/scripts/operations-preview.mjs').then(m=>m.startOperationsPreview(53359))"
```

1. Select **Operations manager · A** and **Northbank Exchange**. On the first day, Main gate needs one patrol guard and has two eligible. Service gate is **Short 1**. Choose **Check skills →** to see Guard 12's expired licence.
2. Choose **+ New template**. Keep Main gate, Patrol and all seven days. Set **Minimum guards** to **2**. Try **06:00 – 18:00** and **Save draft**. The overlap blocks activation. The effective plan stays unchanged.
3. Choose **Edit draft**, change to **18:00 – 06:00 (+1)** and save. Guard 13's training expires during the first night. Review the shortage, tick the acknowledgement and choose **Make effective**. Check the following morning for the carried requirement. No guard is booked.
4. Select **Supervisor · A · North**. Check the effective templates, skills matrix and site history. Supervisor access is read-only. Switch back to the manager to **Revise** or **Retire** a requirement. A revision replaces the entire previous template immediately on activation, even if its dates differ. Retirement requires a reason.
5. Use **Guard posts →** and **Post staffing →** to move between the linked site and its plan. Saving a draft for a newly activated post prevents moving or suspending that post until the reference is cleared. **Refresh** recalculates capacity after employment, credential or leave changes elsewhere.

## Preview decisions and limits

- The local `/api/preview/operations/staffing` handler shares the guard post register, staff, credential rules and approved leave. Demo profiles simulate permissions. Managers plan for assigned sites only. Supervisors see one site and its effective changes. Each demo site draws on a distinct company and branch pool. Northbank and Alder use company A North and South respectively. Westgate uses company B North. Leave links only to existing company A roster identities.
- The demo uses 14 rolling SAST start dates, inclusive date ranges, selected weekdays, four fixed service windows, one draft per site and a minimum of 1–50 guards per skill. A night ends at 06:00 the following day. An evening ending at midnight excludes the following day. Requirements that start on the last date are checked through their end. The calendar displays only the days inside its horizon.
- Eligibility applies to the entire window. Linked credentials must stay valid, employment must be active and approved leave must not intersect. A guard has one skill in this fixture. Different skills add demand. The same post and skill cannot overlap. At most two distinct windows overlap at any instant. Within each skill, the calculation checks each window's shortfall and the combined demand against distinct eligible guards. Shared shortages appear on each affected post and should be counted once. The calendar separates an overnight requirement at midnight. Draft checks cover the whole window.
- Saves, activation, discard and retirement use scoped versions and idempotency keys. Stale capacity requires a refresh. Receipt history keeps prior values, replacement references, actor, time and acknowledged shortages. The effective plan remains visible independently of the draft.
- SEC-015 covers actual shift scheduling and conflict detection. Capacity estimates do not reserve individual guards or prove a feasible schedule. Production still needs authenticated permissions, approved site and skill mappings, durable MariaDB storage and audit, broader scheduling integration and operational acceptance.

## Verification and review

Run `node --test backend/scripts/staffing-preview.test.mjs` and `node --test backend/scripts/*.test.mjs`. The first focused run passed 9 of 10. The new post fixture tried to suspend a draft, which correctly returned TRANSITION. The corrected test checks draft rejection, activation, protection while linked, discard and suspension. All 10 focused tests and all 310 regression tests then passed. Coverage includes scope, malformed requests, missing skills, simultaneous posts, overnight boundaries, date rollover, replay, revisions, employment and leave.

Codex checked the Northbank skills matrix and both calendar weeks in the in-app browser. Company B tests covered a weekday conflict, editing, enforced acknowledgement, activation, Sunday carryover, supervisor visibility, retirement, post navigation and discarding a Response draft. The temporary company B changes remain in its demo history. Company A is ready for testing.

The scoped PM helper was unavailable on DELL. The 11 December snapshot lists SEC-014 and SEC-014-SPEC, SEC-014-DATA, SEC-014-PERM, SEC-014-CORE, SEC-014-API, SEC-014-WEB, SEC-014-E2E and SEC-014-OPS as PROPOSED v1. Live PM status is unverified. No PM record changed. Independent review and original acceptance remain pending.
