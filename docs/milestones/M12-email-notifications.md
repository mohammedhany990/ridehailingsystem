# Milestone 12 - Email Notification Channel + Secured Internal API

## What was built

### 1. Email notification channel (notification-service)
A new `EmailChannel` implements the existing `NotificationChannel` interface, so the
notification service picks it up automatically next to the WebSocket channel, with no
changes to the core notification flow.

- Sends an email for `PAYMENT_SUCCEEDED` and `PAYMENT_FAILED` notifications.
- Looks up the rider's email address and name from the auth service at delivery time.
- Renders a plain-text email: greeting, the notification body, the ride reference, and
  a pointer to the in-app receipt.
- Failures (SMTP down, no address on file, contact lookup failed) are logged and
  swallowed: email delivery can never break the in-app notification flow.

### 2. Internal users API (auth-service)
A new internal-only endpoint exposes the minimum contact data other services need:

- `GET /api/internal/users/{id}` returns the user's id, email, and display name.
- Secured by `InternalTokenFilter`: every request must carry an `X-Internal-Token`
  header matching the configured `INTERNAL_SERVICE_TOKEN` (constant-time comparison).
- Wrong or missing token: `401`. Token not configured: `503` (fail-closed).
- The gateway does not route `/api/internal/**`, so the endpoint is only reachable
  inside the Docker network, service to service.
- The normal JWT filter skips the internal prefix so the two auth mechanisms never
  interfere.

### 3. Configuration
- `INTERNAL_SERVICE_TOKEN` added to `.env.example`, `docker-compose.yml` (auth-service
  and notification-service), and the CI workflow (fixed CI value).
- SMTP settings (`SPRING_MAIL_*`) wired into notification-service with the same
  variable names auth-service already uses; MailHog captures mail in dev/CI.

### 4. End-to-end coverage
- `scripts/e2e.sh` gained a step that polls MailHog after payment confirmation and
  asserts a "Payment successful" email arrived for the rider.
- Step count: 16.

## Tests

| Suite | Tests | Covers |
| --- | --- | --- |
| `InternalUsersApiTest` (auth-service) | 4 | valid token returns user, missing token 401, wrong token 401, unconfigured token 503 |
| `EmailChannelTest` (notification-service) | 4 | sends on payment success with correct to/from/subject/body, skips non-payment types, skips when no contact, SMTP failure does not propagate |
| `RideEventListenerTest` (notification-service) | 1 | full-context Kafka test now boots with the mail sender configured |

Full service suites run in CI on every merge (12 service builds + compose smoke + e2e).

## How it works, in plain words

When a payment completes, the payment service emits an event on Kafka. The
notification service was already turning that event into an in-app notification.
Now it also asks the auth service "what is this rider's email address?", but that
question goes over a private door: the auth service only answers it when the request
carries a shared secret token, and the API gateway (the public door) never forwards
traffic to that path. Once it has the address, it sends a short payment confirmation
email. If anything about email is misconfigured or slow, the rider still gets the
in-app notification; email is an extra, never a single point of failure.

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `INTERNAL_SERVICE_TOKEN` | auth-service, notification-service | shared secret for the internal users API; generate with `openssl rand -hex 32` |
| `SPRING_MAIL_HOST` / `SPRING_MAIL_PORT` / `SPRING_MAIL_USERNAME` / `SPRING_MAIL_PASSWORD` | notification-service | SMTP credentials (same names as auth-service; MailHog in dev) |
| `NOTIFICATIONS_EMAIL_FROM` | notification-service | optional from-address, defaults to `noreply@ryde.local` |
