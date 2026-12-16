# SEC-044 · IEOSUIA Invoices and Accounting adapter

Web checkpoint on DELL, 16 December 2026. Implemented and tested by Codex. Independent review and formal acceptance remain pending. The configured Project Manager helper was missing on DELL. The 11 December snapshot lists SEC-044-WEB as PROPOSED v1. Live state remains unverified. No PM records changed.

[SEC-044](PROJECT_FEATURE_INVENTORY.md#sec-044-ieosuia-invoices-and-accounting-adapter) is F4 Integration, high risk. SEC-008 remains a prerequisite for acceptance.

> Only approved contract charges produce idempotent invoice requests; system never writes finance DB directly

## Walkthrough

Open [Client billing](http://127.0.0.1:53339/#billing) under Analytics in the operations sidebar. For a separate instance with port 53309 free, run `node backend/scripts/operations-preview.mjs` at the repository root and open [the default preview](http://127.0.0.1:53309/#billing).

1. As **Company owner · A**, review Northbank Exchange, SVC-201 v2. Guard coverage and two mobile patrols total R4,000 before demo VAT. Choose **Approve demo charge**.
2. Select **Finance · A**, choose **Lost response** and click **Send demo request**. The charge stays sent. Choose **Look up receipt**. Check that the confirmed invoice matches the R4,600 charge, then **Reconcile source**.
3. Choose **Simulate full credit note** and **Reconcile credit note**. The original invoice remains visible with a linked negative credit and zero net invoiced. Expand **Charge activity** to inspect the transitions and request references.
4. Try **Changed VAT policy** after approving Alder Business Park. Expect a revised draft requiring new approval. **Provider unavailable** leaves an approved draft. **Mismatched receipt** requires lookup. A **Rejected request** reconciles with no invoice.
5. Riverside Offices is ineligible on the sample service date. Company B has only Westgate Logistics.

## Boundaries and mock contract

- The loopback route `/api/preview/operations/billing-integration` uses `mock-v1`. External status is `BLOCKED_EXTERNAL`. Only synthetic data is used. No external calls, payment state, callbacks or finance database access. IEOSUIA Invoices remains the financial authority.
- Demo profiles are selectable and provide no authentication. Owner approval followed by Finance submission and reconciliation is a preview role split. Contracts come from the client portal fixtures. Daily service rates, quantities and the illustrative VAT change from 15% to 14% are sample choices. The server calculates ZAR cents and rounds VAT once on the subtotal. It checks approved contract, service date, client, company, site, version and exact approved source before submission.
- GET returns company-scoped charges. POST takes a shift ID, charge ID, version, operation, sample for send only and a UUID idempotency header. Retry of the same command returns the original event with current records. Changed inputs conflict. The mock provider accepts one daily source per company and contract. Its lookup returns a receipt with the original priced source, outcome, amount and references. Reconciliation checks the stored receipt against lookup. A single simulated full credit can attach to a reconciled invoice and requires a second reconciliation.
- Browser recovery keys last until reload. Restart clears all state. Production requires the approved sandbox API, durable transaction and retry controls, actual contract and tax policies, authenticated permissions, audit retention, rollback and restart checks, and independent review.

## Verification

Codex ran all backend script tests. The initial 167 passed. An additional test covers a provider exception after submission and a failed lookup before recovery. The final run passed all 168, including ten SEC-044 tests. Five changed scripts passed syntax checks.

Browser checks used a separate local instance at 1440, 820 and 360 px. They covered keyboard approval, focus on the lost-response notice, lookup, invoice and credit reconciliation, activity expansion, expired contract blocking, company switch and approval invalidation on a VAT change. The extra exception handling was verified by the final automated run. The user preview starts with fresh data.
