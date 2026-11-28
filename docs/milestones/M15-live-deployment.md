# Milestone 15 - Live Deployment Path

## What was built

Everything needed to run the platform on a public VM with real HTTPS, demoable from
a phone browser.

- **Caddy reverse proxy** (`deploy/Caddyfile`): the only public door. Serves the
  Angular app and proxies `/api/*` and `/ws/*` to the gateway on the same domain,
  with automatic, self-renewing TLS certificates.
- **`docker-compose.prod.yml`**: production override that unpublishes every internal
  port (databases, Kafka, Redis, Eureka, config-server, all 10 services, gateway),
  disables pgAdmin, and adds Caddy on ports 80/443. In production the only things
  reachable from the internet are the web app and the API, over HTTPS.
- **Same-origin frontend**: new `environment.prod.ts` + Angular file replacement;
  the Docker build bakes an empty `gatewayUrl`, so the browser talks to its own
  origin and Caddy routes it. No CORS, no localhost, works from any phone.
- **Deploy workflow** (`.github/workflows/deploy.yml`): one-click redeploy over SSH
  from the Actions tab - pulls latest main on the VM and rebuilds. Inert until
  three repo secrets and one variable are set, so nothing runs by accident.
- **`docs/deployment.md`**: a plain-English walkthrough - Oracle Cloud Always Free
  VM (4 ARM cores / 24 GB, free forever), a free DuckDNS domain, firewall rules,
  the `.env` checklist, and the single run command.

## Why it matters, in plain words

Before this milestone the platform only ran on a developer's machine: the web app
pointed at localhost and every database port hung off the machine. Now there is a
real production shape: one domain, one secure door, everything internal hidden,
HTTPS handled automatically, and a guide that takes him from a cloud signup page to
a link he can open on his phone.

## What is verified vs pending

- Verified: production Angular build compiles with the new environment setup and
  bakes the same-origin config; compose override covers all 18 services; base stack
  and CI gate stay green.
- Pending his action: the actual go-live needs his hosting choice (Oracle Always
  Free recommended) and about 20 minutes of his account setup, then I run the rest.

## Environment / secrets

| Name | Where | Purpose |
| --- | --- | --- |
| `DOMAIN` | VM .env | public domain Caddy serves and certifies |
| `DEPLOY_SSH_KEY` / `DEPLOY_VM_USER` / `DEPLOY_VM_HOST` | GitHub secrets | SSH access for the deploy workflow |
| `DEPLOY_ENABLED` | GitHub variable | set to `true` to arm the deploy workflow |
