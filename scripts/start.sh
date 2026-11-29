#!/usr/bin/env bash
# One command to run the whole stack locally, from a clean checkout or a wiped machine:
#   ./scripts/start.sh
# - creates/repairs .env (random secrets for anything missing or still a placeholder; your own values are kept)
# - starts every service plus MailHog (catches the OTP emails) and the Angular frontend
# - waits until the gateway and every service report healthy, then prints the URLs
# Wipe everything (containers, volumes, databases) with ./scripts/reset.sh
set -euo pipefail
cd "$(dirname "$0")/.."

for bin in docker openssl curl; do
  command -v "$bin" >/dev/null 2>&1 || { echo "ERROR: '$bin' is required but not installed."; exit 1; }
done
docker compose version >/dev/null 2>&1 || { echo "ERROR: Docker Compose v2 ('docker compose') is required."; exit 1; }

COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.e2e.yml)

touch .env
# A variable counts as set when it has a value that is not one of the .env.example placeholders.
is_set() {
  local v
  v=$(grep -E "^$1=" .env | tail -n1 | cut -d= -f2- || true)
  [ -n "$v" ] && [[ "$v" != your_* ]]
}
set_var() {
  { grep -v -E "^$1=" .env || true; } > .env.tmp
  printf '%s=%s\n' "$1" "$2" >> .env.tmp
  mv .env.tmp .env
  echo "  .env: generated $1"
}
ensure() { is_set "$1" || set_var "$1" "$2"; }

echo "==> Preparing .env"
ensure POSTGRES_USER postgres
ensure POSTGRES_PASSWORD "$(openssl rand -hex 12)"
ensure MONGO_USER mongo
ensure MONGO_PASSWORD "$(openssl rand -hex 12)"
ensure SPRING_DATA_REDIS_PASSWORD "$(openssl rand -hex 12)"
ensure JWT_SECRET "$(openssl rand -base64 48 | tr -d '\n')"
ensure INTERNAL_SERVICE_TOKEN "$(openssl rand -hex 32)"
if ! is_set JWT_PRIVATE_KEY || ! is_set JWT_PUBLIC_KEY; then
  key=$(mktemp)
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$key" 2>/dev/null
  set_var JWT_PRIVATE_KEY "$(openssl pkcs8 -topk8 -nocrypt -in "$key" -outform DER | base64 -w0)"
  set_var JWT_PUBLIC_KEY "$(openssl pkey -in "$key" -pubout -outform DER | base64 -w0)"
  rm -f "$key"
fi
# Mail goes to MailHog (http://localhost:8025) in this mode.
ensure SPRING_MAIL_USERNAME e2e
ensure SPRING_MAIL_PASSWORD e2e

echo "==> Building and starting the stack (first build takes several minutes)"
"${COMPOSE[@]}" up -d --build

echo "==> Waiting for services to become healthy"
wait_for() {
  local name=$1 url=$2 tries=${3:-90}
  for _ in $(seq 1 "$tries"); do
    if curl -fsS "$url" >/dev/null 2>&1; then echo "  ok   $name"; return 0; fi
    sleep 10
  done
  echo "  FAIL $name never became healthy ($url)"
  "${COMPOSE[@]}" ps
  "${COMPOSE[@]}" logs --tail=80
  exit 1
}
wait_for gateway http://localhost:8888/actuator/health 90
for port in 8081 8082 8083 8084 8085 8086 8088 8089 8090; do
  wait_for "service:$port" "http://localhost:$port/actuator/health" 60
done
wait_for frontend http://localhost:8080/ 30
wait_for mailhog http://localhost:8025/ 30

cat <<'MSG'

Ready.
  App:      http://localhost:8080
  Mail:     http://localhost:8025   (MailHog: the signup OTP code arrives here)
  Gateway:  http://localhost:8888
Stop:  docker compose -f docker-compose.yml -f docker-compose.e2e.yml down
Wipe all data and start over:  ./scripts/reset.sh
MSG
