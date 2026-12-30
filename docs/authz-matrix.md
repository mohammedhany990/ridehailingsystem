# Cross-user authorisation

What one account may ask for, and what another account's token gets back when it asks for
someone else's ride, receipt, payment, location or earnings. `scripts/authz-matrix.sh` runs the
whole matrix on the real stack in CI: four accounts (two riders, two drivers), one completed and
paid ride between rider A and driver A, then every attempt listed here from the other side.

## The rule this code follows

- **An action on someone else's object is refused with 403.** Cancelling, starting, completing,
  ending early, accepting, recording breadcrumbs, managing offers, moving or removing a driver on
  the map. The caller is authenticated, so this is authorisation, not authentication, and 403 says so.
- **Reading someone else's object by its id is refused with 404.** A ride, a receipt, a payment, a
  driver card, a trail, a notification. A 403 here would confirm that the id exists, which turns
  the endpoint into an oracle for guessing ids. The response body says "not found", the same as for
  an id that was never issued.
- **A user-scoped collection is refused with 403** when the id in the path is not the caller's:
  `/api/rides/driver/{id}/history`, `/api/rides/driver/{id}/pending`, `/api/location/{id}/history`.
- **Never 500 and never 400.** A 400 means the request was malformed, which is a different thing
  from being refused, and a 500 means an unhandled exception escaped. Both were present before this
  pass and are what the matrix now guards.

## Refusals that were not translated before this pass

| Where | Was | Now |
| --- | --- | --- |
| `POST /api/rides/{id}/breadcrumbs` | any authenticated caller could append points to any accepted or in-progress ride | 403 unless the caller is the assigned driver |
| `GET /api/rides/{id}/trail` | any authenticated caller could read any ride's recorded route | 404 unless the caller is a participant |
| `GET /api/rides/{id}/offers`, `PUT .../proposed-fare`, `PUT .../offers/{id}/accept`, `.../decline` | 400 "Only the rider can manage offers on this ride" - an authorisation refusal wearing a validation status | 403 |
| `POST /api/rides/{id}/offers` from a driver the ride was never offered to | 400 | 403 |
| `POST /api/ratings` from someone who did not take part in the ride | 200 with `success: false`, so a cross-user attempt looked like a successful call | 403, and a ride-service lookup that itself refuses is translated into the same 403 rather than swallowed |
| `POST /api/ratings` when ride-service cannot be reached | 200 with `success: false` | 503, so a client can tell "you may not" from "try again in a moment" |

## What the matrix asserts

Owner and participant controls first, so a refusal cannot pass because everything is refused:

- rider A reads her own ride, receipt and trail: 200
- driver A reads the same ride and receipt: 200
- driver A moves herself on the map: 200
- rider A rates driver A on her own completed ride: 200

Then, from the other side:

| Attempt | Expected |
| --- | --- |
| rider B reads rider A's ride | 404 |
| rider B reads rider A's driver card | 404 |
| rider B reads rider A's trail | 404 |
| rider B cancels / starts / completes / ends early rider A's ride | 403 each |
| rider B records a breadcrumb on rider A's ride | 403 |
| rider B lists the fare offers on rider A's ride | 403 |
| rider B counters the fare on rider A's ride | 403 |
| rider B reads / charges / confirms / refreshes rider A's payment | 404 each |
| rider B reads rider A's receipt | 404 |
| rider B reads driver A's ride history or pending offers | 403 each |
| driver B accepts rider A's ride | 403 |
| driver B records a breadcrumb on rider A's ride | 403 |
| driver B reads driver A's ride history or pending offers | 403 each |
| driver B moves driver A on the map | 403 |
| driver B sends driver A's heartbeat | 403 |
| driver B reads driver A's location history | 403 |
| driver B removes driver A from the map | 403 |
| rider B marks rider A's notification read | 404 |
| rider B's notification list | does not contain rider A's notification |
| rider B's earnings summary | zero trips and zero gross while driver A's shows the trip |
| rider A and driver A on the admin ride, stats and payment surfaces | 403 each |
| rider B rates driver A on rider A's ride | 403 |

## Deliberately not refused

- **A driver's live position while online.** `GET /api/location/{driverId}` answers any signed-in
  caller, because the rider's map follows a driver by id and the nearby-drivers endpoint already
  shows the positions of online drivers to anyone looking for a ride. What is closed is everything
  that changes or reads history for a driver who is not you.
- **Driver and vehicle cards shown to riders** (name, rating, plate) during a ride.
- **`GET /api/ratings/summary/{userId}`** - a public reputation figure, no ride or contact detail.

## Known inconsistency left in place

`POST /api/ratings` still answers 200 with `success: false` for a duplicate rating and for rating
yourself. Those are request-level rejections rather than cross-user ones, and the rider and driver
screens read the message out of the body; moving them to 409 and 400 is a separate change with its
own UI work.
