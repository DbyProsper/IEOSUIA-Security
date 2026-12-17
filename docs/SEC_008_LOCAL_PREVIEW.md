# SEC-008 · Service contracts and SLA terms

Codex implemented and tested this local preview on DELL on 17 December 2026. The scoped Project Manager helper is missing on DELL. The 11 December snapshot lists the feature and eight tasks as PROPOSED v1. Live state is unverified. No PM record changed. Independent review and formal acceptance remain pending.

[SEC-008](PROJECT_FEATURE_INVENTORY.md#sec-008-service-contracts-and-sla-terms) is an F1 Commercial feature with prerequisite SEC-007. The original acceptance criterion remains open.

> Effective-dated service contracts govern sites and SLAs; past contract versions remain reconstructible

## Test on DELL

Open [Contracts](http://127.0.0.1:53353/#contracts). To run a new instance when port 53309 is free, use `node backend/scripts/operations-preview.mjs` and open [the default preview](http://127.0.0.1:53309/#contracts). Use fictional data only. Each process has separate in-memory fixtures. Restarting clears edits.

1. As **Account manager · A**, select **Northbank Exchange** and **Amend terms**. Change **Acknowledge within (min)** from 5 to 3, keep tomorrow as the start and choose **Save draft**.
2. Scroll below the current terms. Compare the proposal with the approved version and choose **Submit for review**.
3. Switch **Demo profile** to **Company admin · A**. Scroll to the proposal and choose **Approve version**. The date moves to the first day of v3. Verify 3 minutes. Choose **Today** to see v2 and 5 minutes.
4. Select **v1 · New** under **Approved versions**. Expand **Week of 30 Nov 2026**. Seven minutes met the ten-minute target for that week. The week of 7 December shows seven minutes missing the five-minute target.
5. Switch to **Client · A**. Check that only Northbank Exchange and Alder Business Park are listed, with no rates or internal review history. Alder omits acknowledgement metrics. **Company admin · B** sees only Westgate Logistics.
6. Return to **Account manager · A** and **Today**. Try **Renew contract** at expired Riverside Offices or **New contract** at Southpoint Depot. Approve a new contract and check **Customers** → the chosen customer → **Linked service sites**. Open SVC-206 and check the difference between today and its start date.

## Scope and decisions

The local `/api/preview/operations/contracts` endpoint uses the SEC-007 customer directory. For this demo, one contract schedule belongs to each site. Southpoint is available for an active Company A customer. Approval creates the directory link without granting portal access. Existing links stay bound to their customer. Each approval captures the customer name and reference.

The account manager drafts and submits. The company admin can return or approve. Anyone can switch demo profiles. The API checks actor, company, site, shift, revision and request key. Submission and approval recheck the active customer and directory version. History contains up to 100 changes per site with before and after values, actor and request ID. Refresh after an interrupted save to check the recorded result.

Dates are inclusive in SAST. New versions start after today. Amendment keeps the scheduled expiry and supersedes the latest version prospectively. Early termination preserves targets and rates through a shortened final period. Renewal starts after expiry and can leave an uncovered gap. Each approved version keeps its original dates. Rates use ZAR cents for two fixed services. The SLA fields are shift coverage, patrol completion and acknowledgement time.

The contract screen uses SEC-040 weekly publication logic. It omits weeks crossing a version boundary. The standalone portal has its own demo process. SEC-044 checks eligibility and pricing on its fixed 15 December 2026 service date. Future changes cannot reprice that day. The occurrence-date test exercises the shared lookup only. Live incident processing, SEC-049 drills, dispatch and actual site activation are outside this checkpoint.

## Verification

All 256 backend script tests passed, including eight SEC-008 tests. Changed JavaScript modules passed syntax checks. Run `node --test backend/scripts/contracts-preview.test.mjs` or `node --test backend/scripts/*.test.mjs`.

The in-app browser was unavailable. In desktop Chrome, Codex saved, submitted and approved a fictional Northbank amendment, verified the 18 December v3 and 17 December v2 values, switched companies and clients, and checked the v1 November report. Two offscreen automation clicks required scrolling and visual selection. The automation session reset during the zoom check. Original zoom was restored. Mobile layout verification remains outstanding.

SEC-008-SPEC, SEC-008-DATA, SEC-008-PERM, SEC-008-CORE, SEC-008-API, SEC-008-WEB, SEC-008-E2E and SEC-008-OPS retain their original gates. Remaining work includes authenticated permissions, signed-document links, persistent MariaDB schedules and transaction constraints, durable audit and replay, versioned APIs, operational service enforcement, pending incident integration, authenticated browser checks, rollback evidence and distinct review. No real contracts, signatures, charges or external services are involved.
