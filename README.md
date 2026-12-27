# Ryde - Ride-Hailing Microservices Platform

[![CI](https://github.com/mohammedhany990/ridehailingsystem/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mohammedhany990/ridehailingsystem/actions/workflows/ci.yml)

A full-stack, event-driven ride-hailing platform: **12 Spring Boot microservices** behind an API gateway, an **Angular 20 mobile-first app** (dark/light themes, English + Arabic RTL), and a one-command Docker Compose stack. Payments run through **Stripe in test mode** (or a simulated gateway with no keys), sign-in works with **email + OTP** or **Google**, and the whole flow is exercised end-to-end in CI on every push.

---

## 📸 Screenshots

**Rider**

| Sign in with Google or email | Tiered estimates, promo codes, fare offers (dark) | Same flow in the light theme |
| :---: | :---: | :---: |
| ![Sign in](docs/screenshots/login.png) | ![Fare estimates - dark](docs/screenshots/home-estimates-dark.png) | ![Fare estimates - light](docs/screenshots/home-estimates-light.png) |

| inDrive-style fare negotiation | Live driver tracking + ETA | Test-mode payment |
| :---: | :---: | :---: |
| ![Fare negotiation](docs/screenshots/fare-negotiation.png) | ![Driver on the way](docs/screenshots/trip-active.png) | ![Payment](docs/screenshots/payment.png) |

| Itemized receipt | Trip history | Animated trail replay |
| :---: | :---: | :---: |
| ![Receipt](docs/screenshots/payment-receipt.png) | ![Trip history](docs/screenshots/trip-history.png) | ![Trip replay](docs/screenshots/trip-replay.png) |

**Driver**

| Online, waiting for requests | Incoming request + counter-offer | Daily earnings chart |
| :---: | :---: | :---: |
| ![Driver online](docs/screenshots/driver-online.png) | ![Incoming request](docs/screenshots/driver-request.png) | ![Earnings](docs/screenshots/driver-earnings.png) |

**Platform**

| Admin dashboard (users, rides, revenue) | Full Arabic RTL support |
| :---: | :---: |
| ![Admin dashboard](docs/screenshots/admin-dashboard.png) | ![Arabic RTL](docs/screenshots/profile-arabic-rtl.png) |

*Screenshots are taken from the real Angular production build; the backend is mocked at the HTTP layer for the capture (the live stack runs the same UI against the real services).*

---

## 🏗️ System Architecture

The platform uses a decentralized microservices architecture where each service has a single responsibility and maintains its own database schema (Database-per-Service pattern).

```mermaid
graph TD
    Client([Riders & Drivers]) -->|Port: 8888| Gateway[API Gateway]
    Gateway --> Discovery[Eureka Service Discovery]

    subgraph Microservices
        Gateway --> Auth[Auth Service]
        Gateway --> User[User Service]
        Gateway --> Ride[Ride Service]
        Gateway --> Location[Location Service]
        Gateway --> Pricing[Pricing Service]
        Gateway --> Rating[Rating Service]
        Gateway --> Map[Map Service]
        Gateway --> Payment[Payment Service]
        Gateway --> Notif[Notification Service]
    end

    Ride -->|ride events| Kafka[(Kafka)]
    Kafka --> Payment
    Kafka --> Notif

    subgraph Datastores
        Auth -.-> PG[(PostgreSQL)]
        User -.-> PG
        Ride -.-> PG
        Pricing -.-> PG
        Rating -.-> PG

        Location -.-> Mongo[(MongoDB)]

        Auth -.-> Cache[(Redis)]
        Pricing -.-> Cache
        Location -.-> Cache
    end

    style Gateway fill:#2c3e50,stroke:#34495e,stroke-width:2px,color:#fff
    style Discovery fill:#27ae60,stroke:#2ecc71,stroke-width:2px,color:#fff
    style PG fill:#2980b9,stroke:#3498db,stroke-width:2px,color:#fff
    style Mongo fill:#16a085,stroke:#1abc9c,stroke-width:2px,color:#fff
    style Cache fill:#c0392b,stroke:#e74c3c,stroke-width:2px,color:#fff
```

---

## 🧩 Microservices Directory

| Service Name | Port | Description | Primary Stack |
| :--- | :---: | :--- | :--- |
| **Eureka Server** | `8761` | Service Registry & Discovery for all microservices. | Spring Cloud Eureka Server |
| **Config Server** | `8889` | Centralized configuration for all services, served from `./config-repo`. Secrets stay in `.env` and are injected per container. | Spring Cloud Config Server |
| **API Gateway** | `8888` | Main entry point for clients. Handles routing and security filter integration. | Spring Cloud Gateway |
| **Auth Service** | `8081` | Core authentication provider: registration with OTP email verification, Google sign-in (ID token verification, account linking, find-or-create), JWT access/refresh issuance, password reset, user profile + avatars, admin user stats. | Spring Boot Security, JWT, Redis, PostgreSQL, Google Identity |
| **User Service** | `8082` | Handles user roles (Riders/Drivers), vehicle registration, and profile detail management. | Spring Data JPA, PostgreSQL |
| **Ride Service** | `8083` | Manages the ride lifecycle (`REQUESTED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`), booking calculations, and dispatches each request to a batch of nearby drivers with race-safe offers. | Spring Data JPA, PostgreSQL |
| **Location Service** | `8084` | Real-time driver location updates, geo-indexing, and geospatial query tracking. | MongoDB (2dsphere), Redis, Spring Boot |
| **Pricing Service** | `8085` | Dynamic pricing engine utilizing base rates, per-kilometer/per-minute rules, and surge multipliers. | Spring Data JPA, Redis, PostgreSQL |
| **Rating Service** | `8088` | Stores, records, and aggregates ratings between riders and drivers post-ride. | Spring Data JPA, PostgreSQL |
| **Map Service** | `8089` | Internal routing proxy, distance computations, destination place search (Nominatim), and external mapping provider integration. | Spring Boot |
| **Payment Service** | `8086` | Creates a payment per completed ride from Kafka events, charges via Stripe (test mode) with idempotency keys, verifies webhooks by signature, and publishes payment events. Falls back to a simulated gateway without a key. | Spring Kafka, Stripe, PostgreSQL |
| **Notification Service** | `8090` | Consumes ride and payment events from Kafka and delivers notifications in-app (REST), over WebSocket (STOMP), and by email (payment confirmations), with a pluggable channel design. Looks up rider contact details from the auth service over a token-secured internal endpoint. | Spring Kafka, WebSocket, Spring Mail, PostgreSQL |

---

## 🗄️ Database Architecture

The platform uses a hybrid storage layer customized for performance constraints:
1. **PostgreSQL**: Stores relational, transaction-critical data like user credentials, payment details, ride billing/fares, pricing configurations, and historical ratings.
2. **MongoDB**: Leveraged by `location-service` to run high-performance spatial queries (`$nearSphere`) and track real-time coordinate streams.
3. **Redis**: Utilized as a caching layer for active JWT token validations, fast location-lookup reads, and dynamic pricing caches.

### Automated Initialization & Seeding
All database schemas are automatically initialized, schemas built, and sample data seeded upon running the containerized PostgreSQL and MongoDB servers via:
* `./postgres/init/00-create-databases.sql` creates the five databases (`auth_db`, `user_db`, `ride_db`, `pricing_db`, `rating_db`); each service's schema is managed by **Flyway** migrations (`V1__init.sql` per service, Hibernate runs in `validate` mode).
* `./mongodb/init/01-seed.js` creates the `location_db.driver_locations` collection with its `2dsphere` geo index.

---

## 🚀 Quick Start

### Prerequisites
* Docker and Docker Compose
* (Only for building without Docker) Java 21+ and Maven 3.8+, or the included `./mvnw`

### 1. Clone and run (one command)
```bash
git clone https://github.com/mohammedhany990/ridehailingsystem.git
cd ridehailingsystem
./scripts/start.sh
```

`start.sh` creates `.env` with random secrets for anything missing (your own values are kept), starts every service **plus MailHog and the frontend**, waits until everything is healthy, and prints the URLs:

* App: http://localhost:8080
* **MailHog: http://localhost:8025** - signup OTP emails land here. MailHog is defined in `docker-compose.e2e.yml`, so always start with that file (the script does). If MailHog is down: `docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d mailhog`
* Gateway: http://localhost:8888

Wipe everything (containers, volumes, databases) and start again: `./scripts/reset.sh`.

Optional values in `.env` (see `.env.example`): Stripe **test** keys for the real card sheet, a Google OAuth Client ID for the Google button, and real SMTP credentials if you do not want MailHog (use plain `docker compose up --build -d` then).

### 2. Run manually (same as the script, without the wrapper)
```bash
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up --build -d
docker compose -f docker-compose.yml -f docker-compose.e2e.yml ps
```

### 3. Open the app
* **Angular app:** [http://localhost:8080](http://localhost:8080) - register, verify the OTP from your email, and book a ride
* **API Gateway:** `http://localhost:8888` · **Eureka dashboard:** [http://localhost:8761](http://localhost:8761) · **pgAdmin:** [http://localhost:5050](http://localhost:5050) (`admin@admin.com` / `admin123`)

To exercise the running stack end to end (from registration to payment email):
```bash
bash scripts/e2e.sh
```

---

### Location and place search troubleshooting

- **Wrong current location.** The app shows what the browser reports, including its accuracy and any browser error code, under the location button. A fix worse than 300 m is shown as a circle and is never used as your position. Tap the map to set where you are (rider pickup or driver position): the choice is remembered and wins over browser guesses. Brave on Linux is known to report wrong or coarse locations; Chrome or Firefox usually do better.
- **Destination search.** Search goes through `GET /api/maps/search` (Nominatim, with Photon as fallback, results cached 10 minutes and biased toward the pickup). If the backend cannot reach any geocoder, the browser asks OpenStreetMap directly; if that also fails the app says search is unavailable and you can tap the map instead. Check the backend with `docker compose logs map-service | grep -i "search failed"`.

## 🔗 Gateway Routing Table

All client traffic goes through the **API Gateway** on port `8888`, which validates JWTs at the edge and applies per-route rate limits. Public paths are register / login / Google sign-in / OTP verification / password reset only; everything else needs a valid token.

| Target Service | Path Prefix | Example Endpoint |
| :--- | :--- | :--- |
| **Auth Service** | `/api/auth/**` | `POST http://localhost:8888/api/auth/register` |
| **User Service** | `/api/users/**`, `/api/drivers/**`, `/api/vehicles/**` | `GET http://localhost:8888/api/drivers/{id}` |
| **Ride Service** | `/api/rides/**` | `POST http://localhost:8888/api/rides/request` |
| **Location Service** | `/api/location/**` | `POST http://localhost:8888/api/location/update` |
| **Pricing Service** | `/api/pricing/**` | `GET http://localhost:8888/api/pricing/estimate` |
| **Map Service** | `/api/maps/**` | `GET http://localhost:8888/api/maps/route` |
| **Payment Service** | `/api/payments/**` | `GET http://localhost:8888/api/payments/me` |
| **Notification Service** | `/api/notifications/**` | `GET http://localhost:8888/api/notifications/me` |
| **WebSockets** | `/ws/location/**`, `/ws/notifications/**` | live driver location + notification streams |

Service-to-service endpoints (`/api/internal/**`) are **not routed by the gateway** and require a shared internal token.

---

## 📱 Angular Frontend

A mobile-first **Angular 20** app (standalone components + signals) lives in `./frontend`:

- Design system with CSS custom-property tokens, **dark and light themes**, full **English + Arabic (RTL)** support, reduced-motion and focus-ring accessibility.
- **Leaflet + OpenStreetMap** maps with no paid API keys: tap-to-set pickup/dropoff, **destination place search** with autocomplete (Nominatim), real OSRM route geometry, theme-matched tiles.
- Tiered fare estimates with promo codes, ride request/cancel, **fare negotiation** (offer / counter / accept), test-mode payment and itemized receipt.
- **Driver mode:** go online, location + breadcrumb reporting loop, incoming-request card fed by websocket events with a polling fallback, accept/start/complete, earnings chart.
- Trip history with animated **trail replay**, profile page with avatar upload, live notifications over WebSocket.
- Served by nginx in Docker (`frontend` service in compose) and production-built in CI.

### Optional: local routing engine that prefers main roads

The app uses the public OSRM servers by default. Those routes favour the shortest path, which in villages often means small streets. `./scripts/enable-osrm.sh` builds an OSRM server for Egypt (first run downloads the Egypt OpenStreetMap extract, needs about 4 GB of free RAM and some minutes) with a profile that penalises small roads, and points map-service at it. The main-road route then shows up as one of the route options in the rider app. `./scripts/enable-osrm.sh off` switches back.

## 🔌 API Response Contract

Every service answers with the same envelope, and every failure carries a code the client understands:

```json
{
  "success": false,
  "code": "AUTH_BAD_CREDENTIALS",
  "message": "Invalid email or password",
  "data": null,
  "errors": [{ "code": "VALIDATION_FAILED", "message": "must not be blank", "field": "email" }]
}
```

- `code` is the contract. It comes from a shared `api-contract` module and is stable; the Angular app maps it to English and Arabic text, so the UI is translated at the edge and the server never has to know the user's language.
- `message` stays for logs and for anyone calling the API by hand.
- `errors` lists one entry per bad field on a validation failure.
- Codes are grouped by area: `AUTH_*`, `USER_*`, `RIDE_*`, `PRICING_*`, `RATING_*`, `LOCATION_*`, `PAYMENT_*`, `NOTIFICATION_*`, `MAP_*`, plus `VALIDATION_FAILED`, `REQUEST_REJECTED` and `SERVER_ERROR`.

---

## ⭐ Product Highlights

- **5 ride tiers** (MOTO, STANDARD, COMFORT, XL, PREMIUM) with per-tier base + per-km pricing.
- **Multi-driver dispatch:** a ride request is offered to a batch of nearby drivers at once (configurable batch size); each offered driver gets a RIDE_OFFERED notification, the first atomic accept wins, and the rest are told the offer closed. Fare negotiation counters fan out to every offered driver.
- **Fare negotiation:** rider proposes a price, driver counters or accepts - inDrive-style on top of metered estimates.
- **Event-driven payments:** a Kafka ride-completed event creates the payment; charges go through a pluggable gateway with idempotency keys; receipts are ownership-checked. With Stripe keys set (`STRIPE_ENABLED=true`) the rider pays through a real Stripe Payment Intent in an embedded Stripe Elements card sheet, final status arrives via a signature-verified webhook (`/api/payments/webhook`, public at the gateway, authenticated by Stripe's HMAC signature), and a status-refresh endpoint covers local dev where webhooks can't reach the machine. Without keys, a simulated gateway keeps the full flow runnable.
- **Email notifications:** payment confirmations are delivered by email through the notification service's pluggable channel design, in addition to in-app and WebSocket delivery.
- **Scheduled jobs under ShedLock** (one replica runs each job): stale-ride expiry, daily driver-earnings rollups, location cleanup, stale-driver sweep.
- **Driver earnings** daily chart and **admin dashboards** (users by role, rides by status, revenue) gated by `ROLE_ADMIN`.
- **Security:** OTP email verification, Google sign-in with server-side ID token verification (audience + issuer checked against your client ID), JWT access/refresh tokens with **RS256 asymmetric signing** (auth service signs with the private key; every other service verifies with the public key only, HS256 kept as a dev fallback), gateway-edge token validation, **service-to-service internal APIs** (contact lookup, driver status, stale-driver cleanup) secured with a shared token (constant-time comparison) on paths the gateway never routes, security headers, per-route Redis rate limiting.

## 🌐 Live Deployment

The stack ships with a production path: `docker-compose.prod.yml` unpublishes every internal port, disables pgAdmin, and puts Caddy in front with automatic HTTPS (frontend and API on one domain, `/api/*` and `/ws/*` proxied to the gateway). `docs/deployment.md` walks through a free Oracle Cloud VM + DuckDNS domain, and `.github/workflows/deploy.yml` redeploys over SSH on demand once three repo secrets are set.

## ✅ CI / CD & Testing

Every push to `main` runs the GitHub Actions pipeline (`.github/workflows/ci.yml`):

1. **Build + unit tests** for all 12 backend services and the Eureka/Config servers.
2. **Compose smoke test:** the full `docker compose` stack must come up healthy, which includes the Angular production build (`ng build --configuration production` inside the frontend image).
3. **End-to-end suite** (`scripts/e2e.sh`) against the real running stack: register -> OTP verify (via MailHog) -> login -> profile + avatar -> two drivers online with locations -> promo + tiered estimates -> ride request with multi-driver dispatch (nearby driver sees the pending offer, a far-away driver gets none and cannot accept) -> accept/start/complete with breadcrumbs -> Kafka payment -> charge + receipt -> payment confirmation email (via MailHog) -> notifications -> driver earnings.

## 🛡️ Hardening and load test

Race-safe ride accept with multi-driver dispatch, participant-verified ratings, idempotent Stripe webhooks, Flyway-managed schemas, bounded ride history without N+1 queries, per-request ids in logs. A k6 run in CI (40 req/s sustained for 45 s on a shared runner) measured p95 33 ms with 0 failures. What is verified and what is not covered (no websocket push for driver offers, ride history capped rather than paged) is in `docs/ENGINEERING.md` and `docs/Ryde-Engineering-Report.pdf`.

## ⚠️ Known Limitations

- **Payments are Stripe test mode.** No real money moves, and without `STRIPE_ENABLED=true` the simulated gateway is used instead. Nothing here has been run against a live Stripe account.
- **Google sign-in is verified from the code, not from a real client.** CI checks the endpoint's behaviour with no client configured (503); a real Google client ID has not been exercised end to end.
- **Email is English only.** In-app notifications are rendered by the app in Arabic and English from a notification type and its parameters, but the email channel has no client to render a template, so its text is English.
- **Maps use OpenStreetMap data.** Routing runs on a self-hosted OSRM instance and place search on Nominatim with Photon as a fallback, both free and rate-limited; there is no paid provider and no traffic data. Routing near small villages can prefer local streets over the main road.
- **No live deployment is included.** `docs/deployment.md` describes one path (a free-tier VM plus DuckDuckDNS and Caddy) but nothing is hosted from this repository.
- **Driver tracking is polling-based in the browser** (with WebSocket channels available); the journey verifies the UI through polling, so a dropped socket does not break the flow but is also not detected by it.
- **The load test is a smoke test**, not a capacity measurement: it exercises the request path with k6 and its results are not a benchmark.

---

## 📚 Documentation

- Milestone docs: `docs/milestones/M0` ... `M15` (what each milestone shipped, in plain language).
- Runbooks: `docs/runbooks/` (e.g. JWT secret rotation).
- Architecture and decisions, written for a reviewer: `docs/Ryde-Engineering-Report.pdf`.
- Production deployment guide: `docs/deployment.md`.

---

## 🛠️ Diagnostics & Monitoring

### Service Registry (Eureka Dashboard)
Once the containers are running, navigate to [http://localhost:8761](http://localhost:8761) to view registered microservices, instances, status, and health indicators.

### Spring Boot Actuator Endpoints
Each service exposes health indicators via Spring Boot Actuator:
```bash
# Example check on the Ride Service
curl http://localhost:8083/actuator/health
```

### pgAdmin Panel
Manage PostgreSQL databases in a visual dashboard:
* **URL**: [http://localhost:5050](http://localhost:5050)
* **Login Email**: `admin@admin.com`
* **Login Password**: `admin123`
