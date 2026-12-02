#!/usr/bin/env bash
# Optional: run your own routing engine for Egypt that prefers main roads.
#   ./scripts/enable-osrm.sh        build the Egypt routing data and switch map-service to it
#   ./scripts/enable-osrm.sh off    switch back to the public routing servers
# The first build downloads the Egypt OpenStreetMap extract (a few hundred MB) and needs about 4 GB of free RAM.
set -euo pipefail
cd "$(dirname "$0")/.."
COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.e2e.yml)
touch .env
set_var() {
  { grep -v -E "^$1=" .env || true; } > .env.tmp
  printf '%s=%s\n' "$1" "$2" >> .env.tmp
  mv .env.tmp .env
}
if [ "${1:-on}" = "off" ]; then
  set_var OSRM_BASE_URL https://router.project-osrm.org
  "${COMPOSE[@]}" --profile osrm stop osrm || true
  "${COMPOSE[@]}" up -d map-service
  echo "map-service now uses the public routing servers"
  exit 0
fi
"${COMPOSE[@]}" --profile osrm build osrm
"${COMPOSE[@]}" --profile osrm up -d osrm
set_var OSRM_BASE_URL http://osrm:5000
"${COMPOSE[@]}" up -d map-service
echo "map-service now uses the local routing engine (main-road preference). Hard refresh the browser."
