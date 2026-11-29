#!/usr/bin/env bash
# Wipes the whole local stack INCLUDING all database data (containers, volumes, orphans), then starts it fresh.
#   ./scripts/reset.sh          wipe and start again
#   ./scripts/reset.sh --no-start   only wipe
set -euo pipefail
cd "$(dirname "$0")/.."
docker compose -f docker-compose.yml -f docker-compose.e2e.yml down -v --remove-orphans
echo "Containers and volumes removed (databases wiped)."
if [ "${1:-}" != "--no-start" ]; then
  exec ./scripts/start.sh
fi
