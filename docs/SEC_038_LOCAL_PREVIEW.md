# SEC-038 vehicle trips and telematics adapter

DELL, 15 December 2026. Codex implemented and tested this local preview. Independent review is pending. The scoped Project Manager helper was unavailable on DELL. The 11 December workflow snapshot lists SEC-038-WEB as PROPOSED v1. Current workflow status remains unverified. No PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-038-vehicle-trips-and-telematics-adapter) and developer brief place SEC-038 in F4 Fleet at high risk. Roles are fleet_officer and operator. SEC-037 and SEC-009 are prerequisites. Original acceptance remains open.

> External telematics data is source-attributed, deduped and not falsely reported as live if stale

## Try the training shift

Open [Vehicle trips](http://127.0.0.1:53332/#trips). When the port is free, run `node backend/scripts/trips-demo.mjs` from the repository root. Restarting resets this in-memory shift. Use Vehicles on the same port to see the shared fleet.

1. As Fleet officer · North, inspect TR-001. The simulator produced a reading nine minutes before startup and delivered it on retry eight minutes later. Compare Source and Received in SAST. The position is stale even though delivery was recent.
2. Replay duplicate. The event ID, age and unique count stay unchanged. Import sample to move the marker. Send older point to add a unique historical reading while keeping the last position.
3. Simulate timeout, then Retry delivery. The retry keeps the original source time. Try Bad signature and Replay duplicate. The import warning should remain until a valid new sample arrives.
4. Revoke device and try Import sample. The position stays hidden and history records the rejection. Switch to Operator · North to inspect the read-only trip. The South branch has a separate list.
5. Return to Fleet officer · North, complete the trip and plan another one. With simulated telematics enabled, start the trip and check No feed before importing a sample. Cancel the trip. Plan another with the checkbox clear to exercise Manual only.

## Preview choices and boundaries

- Officers plan, start, complete or cancel trips. Operators view their own branch. The first three example sites belong to North and the remaining three to South. An active vehicle can have one open reservation. Transfer and retirement are blocked during reservation. Start rechecks vehicle status. Completion or cancellation releases the reservation.
- The map shows the selected trip between fictional sites. Atlas simulator generates signed events internally for a trip-specific demo device. No provider endpoint, device input, real location or external map service is used. Revocation lasts for that simulated device. Five minutes from source time is a provisional warning threshold. Refresh for changes from other tabs.
- GET and POST under `/api/preview/operations/trips/{branch}` use the demo actor, shift, version and request-key checks. The shift supports 100 trips. Simulation commands stop at 98 history entries per trip, leaving room to close it.
- Production needs an admitted provider contract, consent and device controls, authenticated roles, durable MariaDB storage, an agreed freshness policy, real integration testing and independent acceptance. The demo checkbox only enables simulation.

## Verification

The initial local suite passed 114 tests. Browser checks covered keyboard replay and result focus, import, older points, timeout and retry, signature failure, revocation and rejection, operator access, completion, planning, starting, cancellation, no feed and manual mode. Codex inspected desktop, 820 px tablet and 390 px phone layouts in a temporary shift.

The tablet view put the stale warning below the map. Codex added status to the map legend, distinguished interrupted imports visually and changed the opening example to a delayed delivery. A ninth SEC-038 regression test checks that ignored events preserve a signature failure. The final suite passed all 115 tests and syntax checks passed for all nine changed JavaScript files. Native mobile testing remains open.

On the fresh shift Codex verified the eight-minute delivery delay, stale label on the 390 px map, DEMO-103 reservation in Vehicles and return link to the trip.
