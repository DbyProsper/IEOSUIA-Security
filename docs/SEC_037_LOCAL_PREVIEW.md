# SEC-037 vehicle register and maintenance

DELL, 15 December 2026. Codex implemented and tested this local SEC-037-WEB preview. Independent review remains pending. The scoped Project Manager helper was unavailable on DELL. The 11 December workflow snapshot lists WEB as PROPOSED v1. Current status is unverified. No PM records changed.

The [feature inventory](PROJECT_FEATURE_INVENTORY.md#sec-037-vehicle-register-and-maintenance) and developer brief place SEC-037 in F4 Fleet at medium risk. The actors are fleet_officer and operations_manager. SEC-001 remains a prerequisite for formal acceptance. Original acceptance stays open.

> Fleet status, inspection and service due dates are visible with authorized branch scope

## Try the training shift

Open [Vehicle register](http://127.0.0.1:53331/#vehicles). When the port is free, run `node backend/scripts/vehicles-demo.mjs` from the repository root. Each restart resets the six fictional vehicles.

1. As Fleet officer · North, choose DEMO-101 and Record service. Enter 49000 km, next service at 59000 km and a future date. Check that Active replaces Service due, the calendar moves the service and the workshop record appears in history.
2. DEMO-102 has expired inspection and licence dates. Record a Pass at 31200 km with a future expiry and a demo photo reference. Check that the licence warning remains until you renew the licence. A failed inspection also puts the vehicle off service.
3. DEMO-104 has reached the mileage threshold before its service date. Check the warning in the vehicle detail.
4. Switch to Operations manager. Choose DEMO-103, transfer it to South branch and inspect the dated transfer in history. Switch back to Fleet officer · North and confirm the vehicle is gone. The South officer can see its current details. Only roles with access to both branches can see transfer receipts.
5. As an officer, add DEMO-555 using number 555 and future dates. Record a passing inspection to activate it. Try the same registration in the other branch. A second assignment must fail.

## Preview choices and boundaries

- Officers maintain their own branch's fleet. Managers handle transfers, manual holds, release and retirement. Release requires a valid licence, a passing current inspection and up-to-date service. Retirement lasts for the rest of the demo shift. These role and transition details are provisional.
- The calendar lists the next service per non-retired vehicle in date order. Refresh for changes made in other tabs or a new SAST day. The server uses the entry date as the service date. The selected action determines the assumed source of the mileage. A demo photo is a generated reference only.
- GET and POST under `/api/preview/operations/vehicles/{branch}` use server timestamps, shift and version checks, unique demo plates and request keys. One in-memory process holds up to 100 vehicles and 100 history entries per vehicle. Prior branch history is filtered by current branch permissions.
- Authenticated access, persistent MariaDB transactions, verified workshop records, actual document and photo handling, native mobile testing and independent acceptance remain outstanding. Trips and telematics belong to SEC-038.

## Verification

The first run passed 104 of 106 tests. One test used a mileage that triggered an extra service warning. Another assumed a transferred vehicle would always be last in the list. Codex corrected the reading and looked up the vehicle by plate. All 106 tests then passed, including eight SEC-037 checks for branch access, duplicate assignment, due dates, evidence, provenance, transfer audit, concurrent writes and lifecycle. JavaScript syntax checks passed.

In a separate temporary shift Codex tested service completion, calendar ordering, inspection evidence, licence renewal and transfer visibility. The first layout clipped the inspection date on a phone. After correcting the inherited grid columns, Codex verified all three dates on desktop and at 390 px and completed registration and activation at phone width.
