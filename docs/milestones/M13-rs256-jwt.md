# Milestone 13 - RS256 Asymmetric JWT Signing

## What was built

The platform's JWTs can now be signed with RS256 (RSA private key) instead of only
HS256 (one shared secret).

- **auth-service** signs access and refresh tokens with the RSA private key when
  `JWT_PRIVATE_KEY` and `JWT_PUBLIC_KEY` are set. Without them it keeps signing with
  HS256, so local development works exactly as before.
- **Every other service and the API gateway** verify tokens with the RSA public key
  when `JWT_PUBLIC_KEY` is set. The private key exists in exactly one place: the
  auth service. No other service can mint a token.
- Verification falls back to the HS256 secret when no public key is configured, so
  the change is opt-in and backward compatible.
- `scripts/generate-jwt-keys.sh` prints a ready-to-paste `JWT_PRIVATE_KEY` /
  `JWT_PUBLIC_KEY` pair for `.env`.
- CI generates a fresh keypair on every run, so the whole gated pipeline (compose
  smoke + end-to-end suite) exercises the RS256 path, not the fallback.
- `scripts/e2e.sh` gained a step that decodes the login token's header and asserts
  `alg == RS256` when keys are configured.

## Why it matters, in plain words

With the old scheme every service held the same secret, and anyone holding it could
both read and create tokens. With RS256 the system works like a wax seal: only the
auth service owns the seal (the private key), while every other service only checks
the stamp (the public key). Even if one service were compromised, an attacker could
not forge login tokens.

## Tests

| Suite | Tests | Covers |
| --- | --- | --- |
| `JwtTokenServiceRs256Test` (auth-service) | 2 | RS256 token verifies with the public key and carries role/userId claims; HS256 and RS256 tokens do not cross-validate |
| e2e token header assertion | 1 | login token header reports `alg: RS256` when keys are configured |
| Full CI gate | - | all 12 builds + compose-smoke + 16-step e2e run with a fresh RSA keypair each run |

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `JWT_PRIVATE_KEY` | auth-service only | base64 PKCS8 RSA private key; signs tokens |
| `JWT_PUBLIC_KEY` | every service + gateway | base64 X509 RSA public key; verifies tokens |

Generate both with `./scripts/generate-jwt-keys.sh`.
