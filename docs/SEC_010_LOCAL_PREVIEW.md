# SEC-010 · Geofences and authorized location zones

Codex implemented and tested this local web and API preview on DELL on 17 December 2026. [SEC-010](PROJECT_FEATURE_INVENTORY.md#sec-010-geofences-and-authorized-location-zones) follows SEC-009 in F1 Operations. The original acceptance criterion remains open.

> Geo coordinates and radius are validated; location outside zone is flagged, not silently accepted

## Test on DELL

Open [Geofences](http://127.0.0.1:53355/#zones) in the in-app browser. Use fictional data only. To restart a stopped preview on that port, run the following from the repository root. Restarting resets all in-memory changes.

```powershell
node -e "import('./backend/scripts/operations-preview.mjs').then(m=>m.startOperationsPreview(53355))"
```

1. Select **Operations manager · A** and **Northbank Exchange**. Choose **Far · 160 m north** and **Check location**. The 100 m zone flags the sample for review. Try **Boundary test** for an uncertain result and **Near** for an inside result.
2. Select **Edit boundary**. Try zero, then 180 m. Keep the centre unchanged and **Save draft**. The illustrated plan shows both boundaries. Check **Far** again. The current 100 m zone still applies.
3. Switch to **Supervisor · A** and **Verify draft**. Switch back to **Operations manager · A** and **Publish zone**. Check **Far** again. The same sample now falls inside. Expand the previous result under **Zone history** to see the original radius, version and sample.
4. Follow **Guard posts →** and return via **Geofence**. Try manager B to see Westgate Logistics only. Select **Stale reading**, **Poor accuracy** or **Possible outlier** and inspect the reasons.
5. Optionally **Retire zone** and confirm. Checks remain unavailable until a new boundary has been saved, verified and published.

## Preview decisions and limits

- The `/api/preview/operations/zones` endpoint shares assigned operations managers and the site register with SEC-009. Only the three assigned demo sites have fictional reference coordinates. The illustrated plan supports click placement and numeric entry. It uses an approximate local projection. The server uses spherical distance.
- The demo accepts whole radii of 10–300 m and centres within 200 m of the reference pin. Samples are fixed offsets north of that pin. Only the effective version is evaluated. The server rejects arbitrary device readings. No GPS, tracking or external map calls are involved.
- The demo marks readings uncertain if their accuracy overlaps the boundary, accuracy exceeds 50 m, or time is in the future or at least two minutes old. Distances above 1 km carry an outlier warning. Outside readings retain their review flag even with these warnings. Flags appear in the zone result and history. They do not send alerts or trigger dispatch.
- The SEC-046 demo map state supplies consent and availability. During an outage a local grid remains usable. Withdrawing consent hides details on the next read and blocks changes and replay. Restoring consent makes prior demo history visible again. The session holds at most 150 history entries per site. Refresh after a lost response before deciding whether to repeat an action.

## Verification and open gates

All 8 focused tests and all 272 script tests passed. Changed JavaScript modules passed syntax checks. Run `node --test backend/scripts/zones-preview.test.mjs` or `node --test backend/scripts/*.test.mjs`. Coverage includes role and site boundaries, revocation, malformed geometry, longitude wrap, time and accuracy edges, publication, retirement, stale writes, replay and shared map state.

The initial browser connection failed while the preview was stopped. After launching it locally, Codex checked Northbank inside, outside, boundary and stale results, zero-radius feedback, centre editing and cancellation, Alder verification and publication at 180 m, and the Westgate manager round trip through Guard posts. The last result now names its sample even when the selector has changed. Alder remains on v2 in this session. A restart restores v1 at 100 m.

The scoped Project Manager helper was unavailable on DELL. The 11 December snapshot lists SEC-010 and SEC-010-SPEC, SEC-010-DATA, SEC-010-PERM, SEC-010-CORE, SEC-010-API, SEC-010-WEB, SEC-010-MOB, SEC-010-E2E and SEC-010-OPS as PROPOSED v1. Current PM state is unverified. No PM records changed. Switching demo profiles exercised role controls. Distinct independent review and formal acceptance remain pending.

Further work includes authenticated assignments and duty checks, durable MariaDB versions and audit history, approved thresholds and retention, polygon editing, mobile integration, operational alert routing, automated browser coverage and rollback evidence.
