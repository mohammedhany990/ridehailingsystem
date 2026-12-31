# Ryde

A ride-hailing platform: a rider sets a pickup and a destination, sees a fare for each vehicle type, requests a ride, and a nearby driver accepts, drives and completes it. Payment, receipt, rating and notifications follow.

Twelve Spring Boot services behind one API gateway, an Angular 20 app in English and Arabic (RTL, dark and light), PostgreSQL, MongoDB, Redis and Kafka, all started by one Docker Compose command.

[![CI](https://github.com/mohammedhany990/ridehailingsystem/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/mohammedhany990/ridehailingsystem/actions/workflows/ci.yml)

---

## Screenshots

Every image below was captured by the browser journey (`e2e-browser/journey.mjs`) against the Docker Compose stack in CI, in the real Angular production build. The whole set, every screen in both languages and both themes, is in [`docs/screenshots`](docs/screenshots).

**Rider**

| Sign in (English, light) | Home (English, dark) | Vehicle types (Arabic, light) | Request sheet (Arabic, dark) |
| :---: | :---: | :---: | :---: |
| ![Sign in](docs/screenshots/shot-en-light-sign-in.png) | ![Home](docs/screenshots/shot-en-dark-home.png) | ![Vehicle types](docs/screenshots/shot-ar-light-vehicle-types.png) | ![Request sheet](docs/screenshots/shot-ar-dark-request-sheet.png) |

**Notifications, home and profile**

| Notifications (Arabic, dark) | Notifications (English, light) | Home (Arabic, light) | Profile (Arabic, light) |
| :---: | :---: | :---: | :---: |
| ![Notifications Arabic](docs/screenshots/shot-ar-dark-notifications.png) | ![Notifications English](docs/screenshots/shot-en-light-notifications.png) | ![Home Arabic](docs/screenshots/shot-ar-light-home.png) | ![Profile](docs/screenshots/shot-ar-light-profile.png) |

**Driver, payment and the reset flow**

| Driver screen (English, dark) | Payment and receipt | Forgot password (English, light) | Reset password (Arabic, light) |
| :---: | :---: | :---: | :---: |
| ![Driver](docs/screenshots/shot-en-dark-driver.png) | ![Payment](docs/screenshots/shot-en-light-payment.png) | ![Forgot password](docs/screenshots/shot-en-light-forgot-password.png) | ![Reset password](docs/screenshots/shot-ar-light-reset-password.png) |

**One price per vehicle type.** Each type has its own fare rule (base, per kilometre, per minute, minimum). Quoted by the pricing service during that run for the same 10 km, 20 minute route:

| Vehicle type | Fare rule (base + per km + per minute) | Estimate |
| :--- | :--- | :--- |
| Motorbike (MOTO) | 5.00 + 3.00/km + 0.50/min | 38.25–51.75 EGP |
| Standard (STANDARD) | 10.00 + 5.00/km + 0.75/min | 63.75–86.25 EGP |
| Comfort (COMFORT) | 15.00 + 7.00/km + 1.10/min | 90.95–123.05 EGP |
| XL | 18.00 + 8.00/km + 1.25/min | 104.55–141.45 EGP |
| Premium (PREMIUM) | 20.00 + 9.00/km + 1.50/min | 119.00–161.00 EGP |

A 35 EGP minimum fare applies to every type, so on a very short trip the cheaper types all land on that minimum; the numbers above are for a route long enough that the rules separate. The payment screen is captured in English and light only: reaching it needs a full ride with a driver, so the journey runs that part once.

---

## What it does

**Rider**
- Pickup and destination on an OpenStreetMap map, destination search with autocomplete, route geometry and distance from OSRM.
- Five vehicle types (MOTO, STANDARD, COMFORT, XL, PREMIUM), each with its own fare rule and its own estimate.
- Promo codes that change both the fare shown and the amount charged, and an optional fare offer the driver can accept or counter.
- Request a ride, follow the driver on the map, cancel before the trip starts.

**Driver**
- Go online, receive offers for nearby rides, accept, start, complete, and see a daily earnings chart.
- Every offer is notified over the notification websocket, with a 15 second polling fallback.

**After the ride**
- The payment is created from the ride-completed event; the rider pays, sees a receipt, and the pay button disappears once the payment succeeded.
- Both sides rate each other once; the new average is written back to the profile.
- In-app notifications in both languages, plus a payment confirmation email.

**Accounts**
- Email and OTP signup, Google sign-in, JWT access and refresh tokens (RS256 when the key pair is set), forgot and reset password.

**Interface**
- English and Arabic with a right-to-left layout, dark and light themes, six viewport sizes checked in the browser journey.

---

## Architecture

```mermaid
flowchart LR
    App["Angular 20 app<br/>rider + driver<br/>EN / AR (RTL), dark / light"] --> GW["API Gateway :8888<br/>routing, JWT check, rate limits"]
    GW --> Auth["auth :8081"]
    GW --> User["user :8082"]
    GW --> Ride["ride :8083"]
    GW --> Loc["location :8084"]
    GW --> Price["pricing :8085"]
    GW --> Pay["payment :8086"]
    GW --> Rate["rating :8088"]
    GW --> Map["map :8089"]
    GW --> Notif["notification :8090"]

    subgraph Edge
        Eureka["Eureka :8761"]
        Config["Config Server :8889"]
    end
    GW -.-> Eureka

    Ride -->|ride-events| Kafka[("Kafka")]
    Kafka -->|RIDE_COMPLETED| Pay
    Kafka -->|ride and payment events| Notif
    Pay -->|payment-events| Kafka

    Auth --> PG[("PostgreSQL<br/>7 databases, 17 tables")]
    User --> PG
    Ride --> PG
    Price --> PG
    Pay --> PG
    Rate --> PG
    Notif --> PG
    Loc --> Mongo[("MongoDB<br/>location_db")]
    Auth --> Redis[("Redis")]
    Price --> Redis
    Loc --> Redis
    GW --> Redis
    Map --> Ext["OpenStreetMap, OSRM, Nominatim"]
    Pay --> Stripe["Stripe (optional)"]
    Notif --> SMTP["SMTP"]
```

A request enters the gateway on 8888, which validates the access token at the edge and applies a per-route rate limit before forwarding it to a service found through Eureka. Configuration comes from `config-repo` through the config server. Reads that cross a service boundary go over Feign with the caller's own token; writes travel as Kafka events, so a slow payment or a restarting notification service cannot hold up a ride.

The same diagram, the service-by-service responsibilities, the data model and both request flows are written up in [`docs/Ryde-Engineering-Report.pdf`](docs/Ryde-Engineering-Report.pdf).

### Services

| Service | Port | Responsibility | Data |
| :--- | :---: | :--- | :--- |
| **API Gateway** | `8888` | Single entry point: JWT validation at the edge, per-route rate limits, routing, websocket proxying. | Redis |
| **Eureka** | `8761` | Service registry and discovery. | in memory |
| **Config Server** | `8889` | Serves configuration from `config-repo` to every service. | git |
| **Auth** | `8081` | Registration with email OTP, sign-in, Google sign-in, access and refresh tokens, password reset, profiles and avatars. | `auth_db`, Redis |
| **User** | `8082` | Roles, driver profiles, vehicles. | `user_db` |
| **Ride** | `8083` | Ride lifecycle, dispatch to a batch of nearby drivers, fare offers, cancellation, breadcrumbs, history. | `ride_db` |
| **Location** | `8084` | Driver positions, nearby-driver queries by distance, live position stream. | MongoDB, Redis |
| **Pricing** | `8085` | One fare rule per vehicle type, estimates, promo codes, surge. | `pricing_db`, Redis |
| **Payment** | `8086` | Payment per completed ride, charge through a gateway interface, webhook verification, receipts, earnings rollup. | `payment_db` |
| **Rating** | `8088` | One rating per person per ride, participant check, average written back. | `rating_db` |
| **Map** | `8089` | Route geometry and distance from OSRM, place search through Nominatim with a fallback. | cache only |
| **Notification** | `8090` | Consumes ride and payment events, stores type + audience + parameters, pushes over websocket, sends payment email. | `notification_db` |

---

## Running it from a clean checkout

Requirements: Docker and Docker Compose.

```bash
git clone https://github.com/mohammedhany990/ridehailingsystem.git
cd ridehailingsystem
./scripts/start.sh
```

`start.sh` writes a `.env` with a random value for anything missing (your own values are kept), starts every service plus MailHog and the frontend, waits until everything is healthy, and prints the URLs:

- App: <http://localhost:8080>
- Gateway: <http://localhost:8888>
- MailHog: <http://localhost:8025>, where the signup and reset codes arrive
- Eureka: <http://localhost:8761> · pgAdmin: <http://localhost:5050> (`admin@admin.com` / `admin123`)

Wipe containers, volumes and databases and start again: `./scripts/reset.sh`. Run it without the script:

```bash
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up --build -d
```

MailHog lives in `docker-compose.e2e.yml`, so start with both files or signup codes have nowhere to land.

### The admin account (dev only)

There is no admin account in the database by default, and no admin password in this
repository. When the stack runs with the `dev` profile - which `docker compose` does by
default, and `start.sh` sets for you - auth-service creates one local operator on first
boot so the operations console at `/admin` is reachable:

- email: `ADMIN_SEED_EMAIL`, default `admin@ryde.local`
- password: `ADMIN_SEED_PASSWORD`, set in `.env` - both variables are listed in `.env.example`

With `ADMIN_SEED_PASSWORD` empty no admin is created at all: nothing is generated, and nothing
is written to the auth-service log. The seeder skips while any admin exists, so booting with the
variable empty and setting it afterwards is fine - the next boot creates the operator normally.
Wipe the volume (`./scripts/reset.sh`) only when an admin already exists from an earlier run with
a password you no longer have: the seeder sees an admin and returns, so the new value is ignored.

That account is created with a temporary password and is forced to set a real one on
first sign-in: login returns a 15-minute token that can only call
`/api/auth/change-password`, and nothing else works until the password is changed. It is
never created outside the `dev` profile: `docker-compose.prod.yml` pins
`SPRING_PROFILES_ACTIVE=prod`, so a production deployment starts with no admin at all and
the first one is created deliberately.

`pgAdmin` (`admin@admin.com` / `admin123`, port 5050) is the database console from
`docker-compose.yml`, not an application login, and `docker-compose.prod.yml` disables it.

### Environment variables

Everything has a working default, which is why the stack comes up with no keys at all. These are the values worth setting (all in `.env`, see `.env.example`):

| Variable | What it does |
| :--- | :--- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | Database credentials. |
| `MONGO_USER`, `MONGO_PASSWORD` | MongoDB credentials. |
| `SPRING_DATA_REDIS_PASSWORD` | Redis password. |
| `JWT_SECRET` | Base64 HS256 secret, used when no RSA key pair is set. |
| `JWT_PRIVATE_KEY`, `JWT_PUBLIC_KEY` | RS256 key pair: auth signs with the private key, every other service verifies with the public one. Generate both with `./scripts/generate-jwt-keys.sh`. |
| `SPRING_MAIL_HOST`, `SPRING_MAIL_PORT`, `SPRING_MAIL_USERNAME`, `SPRING_MAIL_PASSWORD` | SMTP for signup and reset codes. Point it at MailHog for local work. |
| `STRIPE_ENABLED`, `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` | Stripe test keys. Left empty, payments run through the simulated gateway. |
| `GOOGLE_CLIENT_ID` | Google sign-in. Left empty, the Google button is disabled. |
| `INTERNAL_SERVICE_TOKEN` | Shared token for the internal endpoints the gateway does not route (`openssl rand -hex 32`). |
| `DOMAIN` | Public domain for the production compose file. Empty for local work. |

### Tests

```bash
./scripts/e2e.sh                       # API end to end against the running stack
node e2e-browser/journey.mjs           # the browser journey (needs Playwright)
SHOT_TOUR=1 node e2e-browser/journey.mjs   # the same journey plus the screenshots above
```

---

## API response contract

Every service answers with the same envelope, built by one shared module (`api-contract`) that all twelve depend on:

```json
{
  "success": false,
  "code": "AUTH_BAD_CREDENTIALS",
  "message": "Invalid email or password",
  "data": null,
  "errors": [{ "code": "VALIDATION_FAILED", "message": "must not be blank", "field": "email" }]
}
```

- `code` is the contract: a named constant per area (`AUTH_*`, `USER_*`, `RIDE_*`, `PRICING_*`, `PAYMENT_*`, `RATING_*`, `LOCATION_*`, `MAP_*`, `NOTIFICATION_*`, plus `VALIDATION_FAILED`, `REQUEST_REJECTED`, `SERVER_ERROR`). The app maps it to English or Arabic text, so the server never needs the user's language.
- `message` is for logs and for anyone calling the API by hand. Nothing in the app reads it to decide what to do.
- `errors` lists one entry per bad field.

---

## Known limitations

- **Payments are Stripe test mode.** No real money moves, and without `STRIPE_ENABLED=true` the simulated gateway is used. Nothing has been run against a live Stripe account.
- **Google sign-in is verified from the code, not from a real client.** The journey checks the endpoint's behaviour with no client configured; a real Google client id has not been exercised end to end.
- **Email is English only.** In-app notifications are rendered in both languages from their type and parameters, but there is no client to render an email template.
- **Maps use OpenStreetMap data.** Routing runs on OSRM and place search on Nominatim with a fallback, both free and rate limited, with no traffic data. Routing near small villages can prefer local streets over the main road.
- **Driver offers are not pushed on their own channel.** They arrive over the notification websocket with a 15 second polling fallback, so a dropped socket can delay an offer by up to one poll interval.
- **Dispatch is single batch.** If every offered driver declines, the ride waits for the stale-ride expiry job instead of escalating to the next batch.
- **Ride history returns the latest 100 rides** for a rider or a driver; there is no pagination for it.
- **The load test is a smoke test** of the request path, not a capacity measurement.
- **Nothing is deployed from this repository.** `docs/deployment.md` describes one path; no host runs it.

---

## Documentation

- [`docs/Ryde-Engineering-Report.pdf`](docs/Ryde-Engineering-Report.pdf): architecture, service responsibilities, data model, the request-to-payment and password-reset flows, and the decisions with their reasons.
- [`docs/ENGINEERING.md`](docs/ENGINEERING.md): what is verified and what is not, in more detail.
- [`docs/deployment.md`](docs/deployment.md): one production path (a VM, a domain, Caddy for HTTPS).
- [`docs/milestones`](docs/milestones): what each milestone shipped.
- [`docs/runbooks`](docs/runbooks): operational notes, such as rotating the JWT keys.

### Diagnostics

- Eureka dashboard: <http://localhost:8761>
- Actuator health on each service, for example `curl http://localhost:8083/actuator/health`
- pgAdmin: <http://localhost:5050>
