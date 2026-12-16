# SEC-045 · payOS platform subscription interface

DELL web checkpoint, 16 December 2026. Codex implemented and tested the local preview. Independent review and formal acceptance remain pending. The scoped Project Manager helper was unavailable on DELL. The 11 December snapshot records SEC-045-WEB as PROPOSED v1. Live state is unverified and no PM records changed.

[SEC-045](PROJECT_FEATURE_INVENTORY.md#sec-045-payos-platform-subscription-interface) is F4 Integration, high risk. SEC-001 remains a prerequisite for acceptance.

> Subscription status is sourced from authoritative payOS callbacks, not browser payment success

## Walkthrough

Open [Subscription](http://127.0.0.1:53340/#subscriptions) below Client billing. To start a separate fresh instance from the repository root with port 53309 free, run `node backend/scripts/operations-preview.mjs` and open [the default preview](http://127.0.0.1:53309/#subscriptions).

1. As **Company owner · A**, select **Core**, **Authorize demo checkout**, **Open demo checkout**, then **Simulate browser success**. Expect **Inactive** and **Awaiting payOS**.
2. Choose **Platform admin · A**. Select **Invalid signature** and click **Simulate callback**. Try **Payment pending**, then **Payment verified**. Only the final event activates the term. Expand the receipt and activity rows.
3. Repeat the last callback. The receipt count and end date stay unchanged. Try suspension and lifting it.
4. Return to the owner profile and review a renewal. Authorize and open checkout. A verified payment adds 30 days. A failed payment preserves the previous term. Refunding the latest verified renewal restores the earlier end date.
5. Switch to Company B. Expect a separate account with its own history. Try cancellation, timeout and wrong amount.

## Preview contract and limits

- This covers IEOSUIA Security platform billing only. SEC-044 client invoices remain separate. External status is `BLOCKED_EXTERNAL`. No live checkout, payment link, provider account, credential, network call to payOS or real access change is involved.
- The names Core and Plus, prices R490 and R890, 30-day terms, manual same-plan renewals and latest-term full refunds are illustrative. The selectable profiles simulate owner and company-scoped platform admin duties. They do not authenticate a user. Suspensions apply to the demo subscription and block new terms. Expiry is calculated when the server returns state.
- GET `/api/preview/operations/subscriptions` returns a scoped view. POST accepts shift ID, account ID, version, operation and only the corresponding plan or simulation choice. Commands use an actor and company scoped idempotency key with a payload fingerprint. Retries return the original receipt and current state. The history limit is 300 commands per account. Reload clears browser recovery keys. Restart clears the server data.
- The server-only mock-v1 provider signs simulated events with an ephemeral key. The receiver checks signature, identity, company, account, checkout, price in cents, currency, sequence, time and stable event ID. Only verified events can add, refund, suspend or resume terms. Browser return records only the observation. No external webhook endpoint is exposed.
- Acceptance still requires an approved provider contract and sandbox, authenticated permissions, durable MariaDB inbox and transaction tests including rollback, restart recovery, actual entitlement integration, approved commercial rules and independent review.

## Verification

All 177 backend script tests passed, including nine SEC-045 tests. Five changed scripts passed syntax checks. Browser checks at 1440, 820 and 360 px covered keyboard checkout and status focus, browser return, invalid signature, pending and verified callbacks, duplicate delivery, suspension, resume, renewal, refund, company switch and cancellation. The first pass showed a plan-selection hint during checkout. Codex updated the hint and compact navigation label, then checked renewal, refund and cancellation on the revised interface. A separate instance preserves fresh data for user testing.
