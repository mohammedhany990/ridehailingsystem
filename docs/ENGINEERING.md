# Ryde engineering report: hardening, verification and honest coverage

## What is verified, and by what

Every item below is exercised by the GitHub Actions pipeline on each push to main.

| Area | Evidence |
| --- | --- |
| 12 service builds and unit tests | CI `build` jobs |
| Full stack boots healthy under Docker Compose | CI `compose-smoke` |
| API end-to-end flow (register, OTP, ride lifecycle, payment, ratings, notifications) | CI `e2e` using `scripts/e2e.sh` |
| Real browser journey in Chromium, 86 checks, phone and desktop viewports, screenshots saved as an artifact | CI `e2e`, `e2e-browser/journey.mjs` |
| Concurrency: 32 threads racing to accept one ride, exactly one winner; 24 threads rating once, exactly one row; payment status transitions publish once | JUnit tests against H2 in PostgreSQL mode |
| Load test: sustained 40 req/s across estimates, locations and history | k6 step in CI, numbers below |

## Hardening delivered

- Atomic ride claim (conditional update plus version), one active ride per rider and per driver (unique keys).
- Rating: unique (ride, rater); self-rating rejected; the rater must be a participant of a COMPLETED ride and the ratee the other participant, verified against ride-service with the caller's own token. If ride-service cannot be reached the rating is rejected, not accepted.
- Payments: atomic status transitions; Stripe webhook events are recorded by event id and replays are ignored; Stripe runs in test mode only.
- Authorization: ride, location, driver, vehicle, notification and rating endpoints derive the user from the JWT; internal endpoints need a service token.
- Resilience: Feign timeouts, Kafka consumer retry with dead-letter topics, graceful shutdown, health details hidden.
- Data: ride history is capped at the latest 100 rides, fare and cancellation load in the same query (no N+1), composite indexes on (rider, requested time) and (driver, requested time).
- Observability: each request carries an X-Request-Id (gateway generated or validated) that is placed in the log line of every servlet service.

## Load test numbers

Measured in CI on a shared GitHub-hosted runner, 45 seconds, 40 requests per second sustained across three scenarios: 3002 requests, p95 33 ms, max 85 ms, 0 failures. A separate 120 per second burst on one token received 968 HTTP 429 responses, which is the rate limiter working as designed. These are one small run on shared hardware, not a capacity claim.

## Not covered

- No Flyway migrations: schemas are still created by Hibernate `ddl-auto: update`. Fine for this project, not what you would run against production data.
- Driver dispatch offers a ride to drivers one at a time; there is no multi-driver broadcast with a race-safe accept queue beyond the atomic claim.
- Driver ride requests arrive by polling every 4 seconds, not by websocket push.
- Destination place search is not built; destinations are chosen on the map.
- Pagination exists on payments, ratings and notifications; ride history is capped rather than paged.
- No penetration test, no chaos test, no multi-node or multi-region run. Stripe live mode was never exercised.
- The k6 step does not fail the build; its thresholds are advisory.
