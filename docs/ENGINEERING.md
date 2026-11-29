# Ryde engineering report: hardening, verification and honest coverage

## What is verified, and by what

Every item below is exercised by the GitHub Actions pipeline on each push to main.

| Area | Evidence |
| --- | --- |
| 12 service builds and unit tests | CI `build` jobs |
| Full stack boots healthy under Docker Compose | CI `compose-smoke` |
| API end-to-end flow (register, OTP, two-driver dispatch, ride lifecycle, payment, ratings, notifications) | CI `e2e` using `scripts/e2e.sh` |
| Real browser journey in Chromium, 86 checks, phone and desktop viewports, screenshots saved as an artifact | CI `e2e`, `e2e-browser/journey.mjs` |
| Concurrency: 32 threads racing to accept one ride, exactly one winner; 24 threads rating once, exactly one row; payment status transitions publish once | JUnit tests against H2 in PostgreSQL mode |
| Load test: sustained 40 req/s across estimates, locations and history | k6 step in CI, numbers below |

## Hardening delivered

- Atomic ride claim (conditional update plus version), one active ride per rider and per driver (unique keys).
- Multi-driver dispatch: a request fans out to a batch of nearby drivers (ride_dispatch_offers, unique ride+driver, `ride.dispatch.batch-size`), each offered driver is notified (RIDE_OFFERED), only an offered driver can accept (403 otherwise), the first atomic accept wins and losing offers close (RIDE_OFFER_CLOSED). Fare-negotiation counters fan out to all offered drivers, and rider acceptance of a counter resolves the dispatch the same way. Verified in e2e: the nearby driver sees the ride under GET /api/rides/driver/{id}/pending, a driver outside the search radius does not, and that driver's accept attempt returns 403.
- Driver clients learn about offers over the existing notification websocket (RIDE_OFFERED refreshes the request list instantly) with a 15 second polling fallback; no new push channel was built.
- Flyway owns every service schema: a V1__init.sql per service generated from Hibernate's own DDL export, ddl-auto switched to validate, baseline-on-migrate for existing databases.
- Destination place search: GET /api/maps/search proxies Nominatim with connect/read timeouts and a bounded result list; the rider app offers autocomplete at the dropoff stage.
- Rating: unique (ride, rater); self-rating rejected; the rater must be a participant of a COMPLETED ride and the ratee the other participant, verified against ride-service with the caller's own token. If ride-service cannot be reached the rating is rejected, not accepted.
- Payments: atomic status transitions; Stripe webhook events are recorded by event id and replays are ignored; Stripe runs in test mode only.
- Authorization: ride, location, driver, vehicle, notification and rating endpoints derive the user from the JWT; internal endpoints need a service token.
- Resilience: Feign timeouts, Kafka consumer retry with dead-letter topics, graceful shutdown, health details hidden.
- Data: ride history is capped at the latest 100 rides, fare and cancellation load in the same query (no N+1), composite indexes on (rider, requested time) and (driver, requested time).
- Observability: each request carries an X-Request-Id (gateway generated or validated) that is placed in the log line of every servlet service.

## Load test numbers

Measured in CI on a shared GitHub-hosted runner, 45 seconds, 40 requests per second sustained across three scenarios: 3002 requests, p95 33 ms, max 85 ms, 0 failures. A separate 120 per second burst on one token received 968 HTTP 429 responses, which is the rate limiter working as designed. These are one small run on shared hardware, not a capacity claim.

## Not covered

- Driver offers are not pushed over a dedicated websocket topic; clients combine the notification websocket with polling, so an offer can take up to one poll interval to appear if the websocket drops.
- Dispatch is single-batch: if every offered driver declines, the ride waits for the stale-ride expiry job instead of escalating to the next batch of drivers.
- Place search depends on the live public Nominatim service; it is covered by unit tests with a mocked client and by the compose smoke stack boot, not by a live external call in CI.
- Pagination exists on payments, ratings and notifications; ride history is capped rather than paged.
- No penetration test, no chaos test, no multi-node or multi-region run. Stripe live mode was never exercised.
- The k6 step does not fail the build; its thresholds are advisory.
