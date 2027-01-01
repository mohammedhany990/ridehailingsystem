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

Not done: no Stripe webhook event-id store, single-driver dispatch, 4s polling instead of websocket for driver requests, no Flyway migrations, no pagination or N+1 review, IDOR review of user, rating, notification services still pending, no per-service correlation-id MDC, destination place search not built.

## IDOR review, user, rating, notification (23:40 EET)

user-service: every driver and vehicle endpoint derives the user from the JWT userId claim; /api/internal/** is permitAll in the filter chain but guarded by InternalTokenFilter (X-Internal-Token, 503 if unconfigured, 401 if wrong). notification-service: all endpoints use the JWT userId, mark-read is scoped to the owner. rating-service: rater comes from the JWT; self-rating is now rejected. Remaining rating gap: the service does not verify that the rater and ratee took part in a completed ride. Suggested fix for a successor: call ride-service GET /api/rides/{id} with the caller bearer forwarded (it already returns 404 to non-participants), require COMPLETED and ratee equals the other participant.

## Successor guide (written 23:48 EET, Nov 28)

Repo: github.com/mohammedhany990/ridehailingsystem (public), push straight to main (no PRs possible with the token). Token lives in the sandbox vault at /home/sandbox/.vault/github-ridehailingsystem-token-9b92ad/password; set git auth with: git config --unset-all http.extraHeader; git config http.extraHeader "AUTHORIZATION: basic $(echo -n "mohammedhany990:$(cat <that file>)" | base64 -w0)". Never ask the user for secrets in chat.

CI: GitHub Actions workflow "CI". API base https://api.github.com/repos/mohammedhany990/ridehailingsystem/actions with a Bearer token: runs?per_page=N, runs/<id>/jobs, jobs/<id>/logs, runs/<id>/artifacts (k6-results, journey-screenshots, coverage-*), POST runs/<id>/rerun-failed-jobs for Maven Central or Docker Hub flakes, POST runs/<id>/cancel for superseded runs. A change is only done when the whole run is green: builds, compose-smoke, e2e, real-browser journey (86/86 checks). The k6 step is continue-on-error and its thresholds still need re-baselining from real numbers (p95 about 33 ms on the sustained load).

Local tests (local JDK is 17, repo is 21): export JAVA_HOME=/tmp/jdk-17.0.21.1+2 PATH=$JAVA_HOME/bin:/tmp/apache-maven-3.9.9/bin:$PATH; sed -i 's#<java.version>21#<java.version>17#' <svc>/pom.xml; mvn -q -Dmaven.repo.local=/tmp/m2repo -pl <svc> test; then restore with sed back to 21 before committing. If /tmp is gone, download a JDK 17 and Maven 3.9.9 again. Concurrency tests use @DataJpaTest, H2 in PostgreSQL mode, @Transactional(NOT_SUPPORTED) and fixed thread pools with latches.

Standing instructions from the user (Mohammed Hany): honest CV wording and honest coverage, never claim zero defects; no comments in code; documents as English PDF; Stripe test mode only, never --live; UI/UX is the top priority and must work on phone and any desktop screen; config YAML must have no duplicate keys; tell the user nothing until the WHOLE project is finished, then send one final message with the single command: git pull, then docker compose up -d --build (full rebuild, Java 21 images). No interim commands or updates to him. Parent agent messages are relayed to him in Egyptian Arabic.

Next waves: rating participation check (see above), pagination and N+1 review, indexes, Flyway, per-service correlation-id MDC, Stripe webhook event-id store, multi-driver dispatch, websocket for driver requests, destination place search, re-baseline k6 thresholds, final README and PDF doc update, then the final report.

## Status 00:20 EET Nov 29

CI run 46193324423 green on 6be381f: rating participation check (ride-service lookup with caller bearer, COMPLETED only, ratee must be the other participant). Added Stripe webhook event-id store (processed_webhook_events, recorded after successful sync, replays ignored; unit tested locally). Still open: pagination and N+1 review, indexes, Flyway, MDC correlation ids, multi-driver dispatch, websocket driver requests, destination search, k6 threshold rebaseline, README and PDF refresh.

## Status 01:00 EET Nov 29

CI run 46195993156 green on 7c1404f (webhook event-id store; one Maven Central 429 flake rerun). Ride history endpoints (rider and driver) now return at most the latest 100 rides with fare and cancellation fetched in the same query (no N+1), plus composite indexes (riderId, requestedAt) and (driverId, requestedAt). Ride-service tests pass locally on JDK 17. Open: MDC correlation ids, Flyway, multi-driver dispatch, websocket driver requests, destination search, k6 threshold rebaseline, README and PDF refresh.

## Status 03:25 EET Nov 29

Pushed 5d0dfce + d490c7d (CI watching). Multi-driver dispatch (ride_dispatch_offers, batch of 5, RIDE_OFFERED per driver, offered-only accept with 403, first atomic accept wins, losers get RIDE_OFFER_CLOSED; fare counters fan out to offered drivers), GET /api/rides/driver/{id}/pending, driver app refreshes on notification websocket with 15s poll fallback, destination search (GET /api/maps/search via Nominatim, rider autocomplete at dropoff), Flyway V1 migrations on all 7 services with ddl-auto validate. e2e.sh gained two-driver dispatch checks. Local mvn test green on all 8 tested services (JDK 17 recipe now uses ~/toolchain: JAVA_HOME=~/toolchain/jdk-17, maven at ~/toolchain/apache-maven-3.9.9/bin, repo at ~/toolchain/m2repo). Gotcha hit once: config-repo YAML values containing a colon inside ${VAR:default} must be quoted or config-server 500s every /service/default request and the whole stack fails to boot. Open: CI green on final commit, k6 thresholds remain advisory, MDC correlation ids, README/PDF refresh being finalized in this round.

## Known open defects (recorded 1 Jan 2027, not fixed)

### The profile page reads the profile twice
Opening `/profile` produces two identical `GET /api/auth/profile/me` requests, answered in the same millisecond. Unexplained, not solved.

What was observed, all from the browser journey against the live stack:
- The journey counts the responses and reports two; the screenshots and the filled form show the page working.
- Only `ProfileService` requests that path; nothing else in the frontend references `/api/auth/profile/me`.
- Request sharing was moved into `ProfileService.load()`, the single place the request is issued, so a caller joining an open request gets that request. The count did not change, which rules out the two visible callers racing each other.
- `ApiService` has no retry, there is no service worker, and the app is bootstrapped once.

So the second request is issued from somewhere not yet identified. The failing assertion lives on the branch `fix/profile-single-read`, which is deliberately not merged: a change that does not change the evidence does not belong on main. Whoever picks this up should start from a request-level trace (a `request` listener keyed by request identity, not a `response` listener) before changing code.
