# Security web preview on DELL

Implemented and tested by Codex with synthetic fixtures in the local Node preview and in-app browser. Independent review and original runtime acceptance remain pending. The configured Project Manager helper was unavailable. These results describe the local preview only. No provider, payment, dispatch or location service was contacted.

## Batch 1

| Requirement | In-app check and observed result | Node tests passed |
| --- | --- | --- |
| SEC-043 · #qr | Issuing and verifying a candidate left North perimeter at 1/6. Activation raised readiness to 2/6 without a patrol scan. | 9 |
| SEC-044 · #billing | A mismatched invoice receipt of R4,601 against R4,600 held reconciliation. Looking up the receipt allowed reconciliation. | 10 |
| SEC-045 · #subscriptions | Browser success and a skipped callback left access inactive. The verified first callback activated access and advanced the expected sequence to 2. | 10 |
| SEC-046 · #maps | A future timestamp was hidden. The five-second sample appeared and disappeared on expiry with the page open. | 10 |
| SEC-047 · #offline | Queued an incident and incomplete clock-in, lost the first receipt and replayed. Exactly two receipts appeared. Supervisor A kept one as evidence and the applied count stayed at one. | 10 |

SEC-047 exercises handset behaviour in the browser. Native mobile delivery and production persistence remain unverified. The role selector simulates different actors and supplies no independent reviewer attestation.
