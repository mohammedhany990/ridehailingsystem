# Live deployment guide

One VM runs the whole stack behind Caddy (automatic HTTPS). The Angular app and the
API are served from the same domain, so the demo works from any phone browser.

## 1. Create the VM (Oracle Cloud Always Free)

1. Sign up at https://www.oracle.com/cloud/free/ (card for identity check, not charged).
2. Create a Compute instance: image Ubuntu 22.04, shape VM.Standard.A1.Flex
   (Ampere ARM), 4 OCPUs / 24 GB RAM, generate or upload an SSH key.
3. In the VCN's security list, add ingress rules for TCP 80 and 443 from 0.0.0.0/0.
4. Note the public IP.

## 2. Point a domain at it (free)

1. Create a free subdomain at https://www.duckdns.org/ pointing at the VM's public IP,
   e.g. `yourname-ryde.duckdns.org`.

## 3. Prepare the VM

```bash
ssh ubuntu@<VM_PUBLIC_IP>
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2 git
sudo usermod -aG docker ubuntu   # log out and back in after this
git clone https://github.com/mohammedhany990/ridehailingsystem.git
cd ridehailingsystem
cp .env.example .env
```

Fill in `.env` (real secrets, this file never leaves the VM):

- `POSTGRES_USER` / `POSTGRES_PASSWORD` / `MONGO_USER` / `MONGO_PASSWORD` / `SPRING_DATA_REDIS_PASSWORD` - your choice
- `JWT_SECRET` - `openssl rand -base64 48`
- `JWT_PRIVATE_KEY` / `JWT_PUBLIC_KEY` - `./scripts/generate-jwt-keys.sh`
- `INTERNAL_SERVICE_TOKEN` - `openssl rand -hex 32`
- `SPRING_MAIL_HOST` / `SPRING_MAIL_PORT` / `SPRING_MAIL_USERNAME` / `SPRING_MAIL_PASSWORD` - a real SMTP account (e.g. Gmail app password); notification-service uses the same values
- `GOOGLE_CLIENT_ID` - from Google Cloud Console; add `https://<your-domain>` as an authorized JavaScript origin
- `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` / `STRIPE_WEBHOOK_SECRET` - test-mode keys
- `DOMAIN` - your DuckDNS subdomain, e.g. `yourname-ryde.duckdns.org`

## 4. Run it

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Caddy obtains and renews the TLS certificate automatically on first request.
Open `https://<your-domain>` from your phone.

Only ports 80 and 443 are published; every database, broker, and internal service
port is reachable only inside the Docker network in the prod override.

## 5. Optional: one-click redeploys from GitHub

1. Repository Settings > Secrets and variables > Actions:
   - Secrets: `DEPLOY_SSH_KEY` (private key allowed on the VM), `DEPLOY_VM_USER`,
     `DEPLOY_VM_HOST`
   - Variable: `DEPLOY_ENABLED` = `true`
2. Actions > Deploy > Run workflow. It pulls latest main on the VM and rebuilds.
