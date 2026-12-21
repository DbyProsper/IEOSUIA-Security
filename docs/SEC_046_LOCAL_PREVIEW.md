# SEC-046 · Maps and geocoding provider adapter

The authenticated DELL workspace now also offers [opt-in Google Maps site references and Linda navigation](GOOGLE_AND_LINDA.md). The walkthrough below describes the local provider simulation.

DELL web checkpoint, 16 December 2026. Codex implemented and tested this local preview. Independent review and formal acceptance are pending. The scoped Project Manager helper was unavailable on DELL. The 11 December workflow snapshot lists SEC-046-WEB as PROPOSED v1. Live state is unverified and no PM records changed.

[SEC-046](PROJECT_FEATURE_INVENTORY.md#sec-046-maps-and-geocoding-provider-adapter) is F4 Integration, medium risk. SEC-010 is the prerequisite.

> Location rendering exposes provider and freshness; outages degrade safely without making GPS data up

## Walkthrough

Open [Site map](http://127.0.0.1:53341/#maps) below Sites, or open **Sites → Riverside Offices → View map**. To start a separate fresh instance from the repository root with port 53309 free, run `node backend/scripts/operations-preview.mjs` and open [the default preview](http://127.0.0.1:53309/#maps).

1. Choose **Current reading** and **Run lookup**. Find the dark site pin, blue sample overlay and Demo Atlas provider. Check the three timestamps, ages and accuracy. **Refresh** reads existing state. Only a new sample supplies a new reading.
2. Try **Provider outage**, **Rate limit** or **Provider timeout**. The blue marker disappears. The verified cached reference retains its original time. **Repeat last response** cannot revive the overlay. Expand the history for the actor, request ID and outcome.
3. Try **Outdated map tiles**, **Poor accuracy**, **Stale reading** and **No reading**. Check the reason for hiding the overlay. **Wrong company cache** removes all markers and the map. Run **Current reading** to recover.
4. Apply **Consent withdrawn**, then run **Current reading**. Both markers must stay hidden. Apply **Restore demo consent**, then run a new lookup. Similarly, **No provider** requires **Provider admitted** before another lookup can work.
5. Switch to **Supervisor · A** or **Operator · B**. The site list and history follow the selected scope. If a linked site is outside that scope, choose one of the available sites.

## Preview contract and limits

- External status is `BLOCKED_EXTERNAL`. Demo Atlas is a local fixture. The illustration is unscaled. The mock geocoder uses the existing fictional site grid, with separate synthetic sample readings. No address submission, device location, external tiles, GPS, dispatch or tracking is involved. The older overview and trip illustrations are separate fixtures.
- Illustrative thresholds are 120 seconds for the sample, ±50 m maximum reported uncertainty, 24 hours for tiles and seven days for the site reference. Outdated tiles are muted and labeled. Expired site references are withheld. The browser recomputes ages and requests current state on expiry or return to the tab. Other sessions' changes require a refresh.
- GET `/api/preview/operations/maps` projects only the selected demo actor's assigned company sites. POST accepts the shift ID, site ID, version and scenario with an actor and company scoped idempotency key. Replays return the original receipt and current scoped state. Server checks include mock contract, signed response identity, company, site, sequence, freshness, geometry and consent. Each scenario records the actor, before and after state, time and request ID without coordinates. Server data resets on restart. Each site allows 300 commands. Browser recovery keys clear on reload.
- Demo profiles and scenario controls simulate roles and settings. Acceptance still requires authenticated permissions, approved provider and data rights, privacy and retention rules, real SEC-010 validation, durable cache and receipts, sandbox integration, mobile validation and distinct independent review.

## Verification

All 186 backend script tests passed, including nine SEC-046 tests. Five changed scripts passed syntax checks. Browser checks at 1440, 820 and 360 px covered keyboard activation and focus, degraded map states, repeat responses, consent, company and supervisor scopes, and the site detail link. The first mobile pass showed repeated warning text. Codex consolidated the warning, separated consent restoration from lookups and retested those flows. The user checkpoint uses a fresh instance.
