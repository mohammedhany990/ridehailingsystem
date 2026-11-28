# Milestone 14 - Service-to-Service Authorization Audit + Internal Driver API

## What was found

A security audit of every cross-service HTTP call in the platform found two real
problems:

1. **IDOR on driver status endpoints.** `PUT /api/drivers/{userId}/start-ride` and
   `/finish-ride` accepted any authenticated user's JWT and changed ANY driver's
   status - the path id was never checked against the caller. These were reachable
   through the public gateway. (Ride-service called them with the rider's token to
   flip the driver's status, which only worked because nothing checked ownership.)
2. **Silently broken stale-driver cleanup.** location-service's scheduler calls
   `POST /api/drivers/mark-offline` with no credentials at all, so user-service
   rejected it with 401 on every run - stale drivers were never actually marked
   offline.

## What was built

- **user-service** now hosts a dedicated internal API:
  `PUT /api/internal/drivers/{userId}/start-ride`, `/finish-ride`, and
  `POST /api/internal/drivers/mark-offline`, guarded by the same
  `InternalTokenFilter` pattern introduced with the auth service (X-Internal-Token
  header, constant-time comparison, 401 wrong/missing, 503 unconfigured). The three
  public versions are deleted.
- **ride-service** and **location-service** call the internal API with the shared
  internal token instead of forwarding a user's bearer token (or nothing).
- The gateway never routes `/api/internal/**`, so these endpoints are reachable
  only inside the Docker network.
- User-facing endpoints are unchanged: drivers still flip their own status via
  `/api/drivers/me/*` with their own JWT, and user-context propagation (forwarding
  the caller's JWT) remains the design for user-scoped calls like nearby-drivers.

## Why it matters, in plain words

Before, anyone logged in - a rider, a stranger - could flip any driver's status by
guessing an id, straight through the public API. Now only other platform services
holding a shared secret can do that, over a private door the gateway never opens.
And the background job that cleans up drivers who stopped sending heartbeats
actually works now; it had been quietly failing the whole time.

## Tests

| Suite | Tests | Covers |
| --- | --- | --- |
| `InternalDriverApiTest` (user-service, new) | 5 | valid token reaches start-ride and mark-offline, missing/wrong token 401 without touching the service, unconfigured 503 |
| `DriverRideStatusEndpointTest` (user-service, migrated) | 2 | controller delegation, now against the internal controller |
| ride-service / location-service | all existing | compile + suites green with the new client signatures |
| e2e | 16 steps | driver online -> ride start/complete exercises the internal calls on the real stack |

## Environment variables

`INTERNAL_SERVICE_TOKEN` now also feeds user-service, ride-service, and
location-service (same value everywhere, already in `.env.example` and CI).
