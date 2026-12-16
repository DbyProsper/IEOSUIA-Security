# SEC-007 · Security customers and contact relationships

Codex implemented and tested this local preview on DELL on 16 December 2026. The scoped Project Manager helper was missing. The 11 December snapshot lists SEC-007 and its eight tasks as PROPOSED v1. Live workflow state is unverified. No PM record changed. Independent review and formal acceptance remain pending.

[SEC-007](PROJECT_FEATURE_INVENTORY.md#sec-007-security-customers-and-contact-relationships) is an F1 Commercial feature with prerequisite SEC-003. The original acceptance criterion remains open.

> Company A customers are invisible to Company B; contacts have explicit communication consent state

## Test on DELL

Open [Customers & contacts](http://127.0.0.1:53350/#customers) under Company settings. For a new preview instance run `node backend/scripts/operations-preview.mjs` with port 53309 free and use [the default preview](http://127.0.0.1:53309/#customers). Use fictional names only.

1. As **Account manager · A**, expand **Linked service sites** for Acacia Properties. Select **Eligible escalations**. Only Nandi Demo qualifies.
2. Choose **+ New customer** and try reference AC-101. Correct the duplicate to TR-409. Create the lead, then choose **Edit customer**, select **Active** and save.
3. Use **+ Add contact** to add Ada Demo as **Escalation** with email consent **Granted**. Verify that Ada appears under **Eligible escalations**.
4. Edit Ada, select **Withdrawn** and save. Check the empty escalation list and expand **Contact updated** under Change history for both values. Under **All contacts**, use Edit and **Revoke contact** to close the relationship permanently.
5. Switch to **Company admin · B**. Search for TR-409. Company A records and history should be absent. Switch back to A and search for Ada Demo.

## Preview choices and limits

The local `/api/preview/operations/customers` endpoint resolves the selected synthetic company admin or account manager on each request. Both roles manage their company's directory. Anyone using the demo can switch profiles. References are unique within the company regardless of case. Mutations check shift identity, customer version, allowed fields and actor-bound request keys. After an interrupted save, refresh and inspect history before retrying. The server retains up to 40 customers and 100 changes per company and 20 contacts per customer in memory. Restarting clears changes.

The proposed lifecycle starts at Lead, then Active. Active customers may become Inactive and return to Active. Either may be archived permanently. Existing demo client IDs link to read-only SEC-040 contract references by organization and client. These links include historical sites and grant no portal access. Editing a customer does not change a contract or subscription.

For this checkpoint each relationship has one role and a generated `example.invalid` address. The role is the email purpose. The form requires a new consent selection on role changes. Only active customers with a current, unrevoked relationship and Granted consent qualify. Pending, Declined and Withdrawn block eligibility. Revocation withdraws consent and locks the relationship. A unit test rechecks an earlier contact version after withdrawal and regrant. No customer message enters the guard outbox or a provider.

## Verification

All 248 backend script tests passed including seven SEC-007 tests. Five changed scripts passed syntax checks. Run `node --test backend/scripts/customers-preview.test.mjs` or `node --test backend/scripts/*.test.mjs`.

The first browser session verified lead creation and history, then automation timed out during activation. A fresh session verified activation of Summit Offices, adding a contact, purpose change clearing consent, withdrawal removing escalation eligibility, history and company switching. No horizontal page overflow was observed at 360, 820 or 1440 px.

SEC-007-SPEC, SEC-007-DATA, SEC-007-PERM, SEC-007-CORE, SEC-007-API, SEC-007-WEB, SEC-007-E2E and SEC-007-OPS retain their original gates. Remaining work includes approved role and consent rules, authenticated scope, MariaDB constraints and rollback, durable audit and replay, versioned paged APIs, actual queued-message revalidation, authenticated browser coverage, operational evidence and distinct review.
