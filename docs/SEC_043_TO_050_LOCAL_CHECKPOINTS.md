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

## Batch 2

| Requirement | In-app check and observed result | Node tests passed |
| --- | --- | --- |
| SEC-048 · #privacy | Allowed one sample, withdrew consent, verified a new sample was refused and exported one existing sample as auditor. Advancing 24 hours purged the sample. The data requests and exports view still showed the count released. | 10 |
| SEC-049 · #sla | Reviewed a dry run, acknowledged INC-001 in the incident log and returned to SLA rules. The warning changed the forecast from “Would escalate” to “Already met” and withheld activation. Version 2 activated with no escalation. | 11 |
| SEC-050 · #readiness | The damaged backup stopped at 4/5 as expected. An intact copy passed 5/5, recovered both events, preserved the evidence-only decision and denied revoked device access. Rehearsed all three manual steps, forwarded the demo review and recorded a hold. Six receipts linked to the same result checksum. | 10 |

The first SEC-049 test run passed 10 of 11. The new assertion expected the oldest incident first. Corrected it to match the existing newest-first list and reran successfully. The readiness checksum checks the original results and receipt references. It gives no signature or authenticity guarantee for the mutable action log.

## Combined verification on 20–21 December 2026 SAST

Ran `node --test backend/scripts/*.test.mjs` after the individual checkpoint checks. All 502 tests passed with zero failures, skips or cancellations. Opened all eight routes at a 360 px browser viewport without horizontal page overflow and restored normal browser size. The test servers used separate demo sessions from the clean handoff at [QR credentials](http://127.0.0.1:53398/#qr).

To start a fresh session on the default port, run `node backend/scripts/operations-preview.mjs` from the repository root and open [the default preview](http://127.0.0.1:53309/#qr). Server state is temporary. The in-browser handset queue is specific to its origin and shift.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md) ends at SEC-050. Real provider contracts, durable MariaDB recovery, device verification, signed performance and recovery targets, security and privacy review, original runtime acceptance and the owner's release decision remain open. Release stays on hold.
