# Engineering handoff

State of the hardening work. Keep this file current; it is the source of truth for whoever continues.

## Baseline (verified in CI, browser journey 86/86)
- Java 21, Spring Boot 3.5.14, virtual threads on blocking services (gateway excluded), Hikari pool 10 per service (DB_POOL_SIZE).
- CI: 12 service builds, compose-smoke, e2e (scripts/e2e.sh + e2e-browser/journey.mjs Playwright journey with screenshots artifact).

## Hardening wave 1: concurrency (done, tests race real threads on H2)
- Ride accept: conditional UPDATE guarded by status=REQUESTED plus @Version (RideClaimConcurrencyTest, 32 threads, exactly 1 winner).
- Rating: unique (rideId, raterId) in DB, duplicate surfaced as normal error (RatingConcurrencyTest, 24 threads, exactly 1 row).
- Payment: atomic status transitions for charge claim, simulated confirm and webhook sync so events publish once; unique rideId (PaymentTransitionConcurrencyTest).
- Not covered yet: driver busy check across two rides is still check-then-act (needs a partial unique index on Postgres), Stripe webhook event-id store, request-ride Idempotency-Key, dispatch to several drivers, websocket fan-out.

## Remaining plan
2. Resilience4j timeouts/retry/circuit breaker on all Feign calls, bounded executors, Kafka consumer idempotency + DLQ.
3. Security sweep: authz on every endpoint, IDOR tests, CORS, rate limits, secrets, validation, one error contract.
4. Flyway migrations, indexes/N+1, pagination, correlation id logs, readiness probes, resource limits.
5. k6 load test in CI with published numbers (runner hardware stated).

## Operating notes
- Push to main only with the token header (see repo owner's vault); each change must be CI-green.
- Config YAML: no duplicate keys (compose refuses). Payment is test mode only.

## Status at 23:15 EET, Nov 28 (CI run 46188656560 green on fb511a35)

Done and CI-verified: atomic ride claim, one active ride per rider and per driver (unique keys), rating and payment atomic transitions, Kafka retry with dead-letter topics, Feign timeouts, ride and location ownership checks, gateway X-Request-Id, graceful shutdown, health details hidden, k6 load test.

k6 first real numbers (CI runner, 45s, 40 req/s sustained across estimates, locations and history): 3002 requests, p95 33 ms, max 85 ms, 0 failures on the sustained scenarios; a 120/s burst on one token got 968 HTTP 429 responses, as designed.

Not done: driver-busy check inside fare negotiation acceptOffer is still non-atomic, no Stripe webhook event-id store, single-driver dispatch, 4s polling instead of websocket for driver requests, no Flyway migrations, no pagination or N+1 review, IDOR review of user, rating, notification services still pending, no per-service correlation-id MDC, destination place search not built.
