#!/usr/bin/env bash
set -euo pipefail

if [ -f .env ]; then
  set -a; . ./.env; set +a
fi

GW="${GW:-http://localhost:8888}"
MAILHOG="${MAILHOG:-http://localhost:8025}"
FRONTEND="${FRONTEND:-http://localhost:8080}"
TS=$(date +%s)
RIDER_EMAIL="rider_${TS}@e2e.test"
DRIVER_EMAIL="driver_${TS}@e2e.test"
DRIVER2_EMAIL="driver2_${TS}@e2e.test"
PASS="Password123!"

say() { echo "== $*"; }
fail() { echo "E2E FAIL: $*" >&2; exit 1; }

req() {
  local attempt
  for attempt in $(seq 1 12); do
    if curl -fsS "$@"; then return 0; fi
    sleep 5
  done
  return 1
}

fetch_otp() {
  local email="$1" otp="" i msg body cte
  for i in $(seq 1 30); do
    msg=$(curl -fsS "$MAILHOG/api/v2/messages?limit=50" \
      | jq -c --arg to "$email" '[.items[] | select(.To[0].Mailbox + "@" + .To[0].Domain == $to)][0] // empty' || true)
    if [ -n "$msg" ]; then
      cte=$(echo "$msg" | jq -r '.Content.Headers["Content-Transfer-Encoding"][0] // ""' | tr '[:upper:]' '[:lower:]')
      body=$(echo "$msg" | jq -r '.Content.Body // ""')
      if [ "$cte" = "base64" ]; then
        body=$(echo "$body" | tr -d '\r\n' | base64 -d 2>/dev/null || true)
      else
        body=$(echo "$body" | sed 's/=\r\n//g; s/=\n//g')
      fi
      otp=$(echo "$body" | grep -oE 'id="otp-code">[0-9]{6}<' | grep -oE '[0-9]{6}' | head -1 || true)
      [ -z "$otp" ] && otp=$(echo "$body" | grep -oE '<td[^>]*>[0-9]{6}</td>' | grep -oE '[0-9]{6}' | head -1 || true)
      [ -z "$otp" ] && otp=$(echo "$body" | grep -oE '<h1>[0-9]{6}</h1>' | grep -oE '[0-9]{6}' | head -1 || true)
    fi
    [ -n "$otp" ] && break
    sleep 2
  done
  printf '%s' "$otp"
}

register_and_verify() {
  local name="$1" email="$2" role="$3" base="${4:-$GW}"
  say "register $role $email (via $base)"
  local attempt
  for attempt in $(seq 1 12); do
    if curl -fsS -X POST "$base/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"name\":\"$name\",\"email\":\"$email\",\"phone\":\"01000000000\",\"password\":\"$PASS\",\"role\":\"$role\"}" > /dev/null; then
      break
    fi
    [ "$attempt" = "12" ] && fail "register $role"
    sleep 5
  done
  local otp
  otp=$(fetch_otp "$email")
  [ -n "$otp" ] || fail "no OTP mail for $email"
  if ! curl -fsS -X POST "$base/api/auth/verify-email" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"otp\":\"$otp\"}" > /dev/null; then
    echo "DEBUG cte=$cte otp=$otp"
    echo "DEBUG body head: $(echo "$body" | head -c 300)"
    fail "verify-email $role"
  fi
}

login_json() {
  local body attempt
  for attempt in $(seq 1 6); do
    body=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$1\",\"password\":\"$PASS\"}") && { printf '%s' "$body"; return 0; }
    [ "$attempt" = "6" ] && return 1
    sleep 10
  done
  return 1
}

login() {
  local body
  body=$(login_json "$1") || fail "login $1 http error"
  echo "$body" | jq -r '.data.accessToken // empty'
}

register_and_verify "E2E Rider" "$RIDER_EMAIL" RIDER "$FRONTEND"
register_and_verify "E2E Driver" "$DRIVER_EMAIL" DRIVER
register_and_verify "E2E Driver Two" "$DRIVER2_EMAIL" DRIVER

RIDER_TOKEN=$(login "$RIDER_EMAIL"); [ -n "$RIDER_TOKEN" ] || fail "rider login"
if [ -n "${JWT_PRIVATE_KEY:-}" ]; then
  TOKEN_HEADER=$(echo "$RIDER_TOKEN" | cut -d. -f1 | tr '_-' '/+')
  case $(( ${#TOKEN_HEADER} % 4 )) in 2) TOKEN_HEADER="$TOKEN_HEADER==";; 3) TOKEN_HEADER="$TOKEN_HEADER=";; esac
  ALG=$(echo "$TOKEN_HEADER" | base64 -d 2>/dev/null | jq -r '.alg // empty')
  [ "$ALG" = "RS256" ] || fail "expected RS256 token, got alg=$ALG"
fi
DRIVER_TOKEN=$(login "$DRIVER_EMAIL"); [ -n "$DRIVER_TOKEN" ] || fail "driver login"

say "a password reset ends every session that was issued before it"
REVOKE_EMAIL="revoke_${TS}@e2e.test"
REVOKE_PASS="Password456!"
register_and_verify "E2E Revoke" "$REVOKE_EMAIL" RIDER
SESSION_A=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$REVOKE_EMAIL\",\"password\":\"$PASS\"}") || fail "first session login"
A_TOKEN=$(echo "$SESSION_A" | jq -r '.data.accessToken // empty')
A_REFRESH=$(echo "$SESSION_A" | jq -r '.data.refreshToken // empty')
SESSION_B=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$REVOKE_EMAIL\",\"password\":\"$PASS\"}") || fail "second session login"
B_TOKEN=$(echo "$SESSION_B" | jq -r '.data.accessToken // empty')
B_REFRESH=$(echo "$SESSION_B" | jq -r '.data.refreshToken // empty')
[ -n "$A_TOKEN" ] && [ -n "$B_TOKEN" ] && [ -n "$B_REFRESH" ] || fail "two sessions did not both get tokens"
sleep 1
curl -fsS -X POST "$GW/api/auth/forgot-password" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$REVOKE_EMAIL\"}" > /dev/null || fail "forgot-password"
RESET_OTP=$(fetch_otp "$REVOKE_EMAIL")
[ -n "$RESET_OTP" ] || fail "no reset OTP mail for $REVOKE_EMAIL"
curl -fsS -X POST "$GW/api/auth/reset-password" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$REVOKE_EMAIL\",\"otp\":\"$RESET_OTP\",\"newPassword\":\"$REVOKE_PASS\"}" > /dev/null || fail "reset-password"

B_NEXT=$(curl -s -o /dev/null -w '%{http_code}' "$GW/api/auth/profile/me" -H "Authorization: Bearer $B_TOKEN")
case "$B_NEXT" in
  401|403) ;;
  *) fail "a token issued before the reset was still accepted by auth-service (HTTP $B_NEXT)" ;;
esac
B_GW=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$GW/api/pricing/estimate" \
  -H "Authorization: Bearer $B_TOKEN" -H 'Content-Type: application/json' \
  -d '{"pickupLatitude":30.1,"pickupLongitude":31.0,"dropoffLatitude":30.2,"dropoffLongitude":31.1,"vehicleType":"ECONOMY"}')
[ "$B_GW" = "401" ] || fail "the gateway still routed a token issued before the reset (HTTP $B_GW)"
# auth-service answers an unusable refresh token with 400 and AUTH_REFRESH_TOKEN_INVALID (InvalidRefreshToken
# is defined that way), so the refusal is asserted by status and code rather than by guessing 401.
B_REFRESH_OUT=$(curl -s -w '\n%{http_code}' -X POST "$GW/api/auth/refresh" -H "Refresh-Token: $B_REFRESH")
B_REFRESH_CODE=$(echo "$B_REFRESH_OUT" | tail -1)
B_REFRESH_BODY=$(echo "$B_REFRESH_OUT" | sed '$d')
[ "$B_REFRESH_CODE" = "400" ] || fail "a refresh token issued before the reset was answered with HTTP $B_REFRESH_CODE, not the invalid-refresh-token refusal"
echo "$B_REFRESH_BODY" | jq -e '.code == "AUTH_REFRESH_TOKEN_INVALID"' > /dev/null \
  || fail "a refresh token issued before the reset was refused without saying it is invalid: $B_REFRESH_BODY"
A_NEXT=$(curl -s -o /dev/null -w '%{http_code}' "$GW/api/auth/profile/me" -H "Authorization: Bearer $A_TOKEN")
case "$A_NEXT" in
  401|403) ;;
  *) fail "the resetting session's old token was still accepted (HTTP $A_NEXT)" ;;
esac
NEW_TOKEN=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$REVOKE_EMAIL\",\"password\":\"$REVOKE_PASS\"}" | jq -r '.data.accessToken // empty')
[ -n "$NEW_TOKEN" ] || fail "login with the new password after a reset"
NEW_ME=$(curl -s -o /dev/null -w '%{http_code}' "$GW/api/auth/profile/me" -H "Authorization: Bearer $NEW_TOKEN")
[ "$NEW_ME" = "200" ] || fail "the session created after the reset was refused (HTTP $NEW_ME)"
# Positive control: refresh still works for a token minted after the reset, so the refusal above is the
# revocation and not a refresh endpoint that stopped working altogether.
NEW_REFRESH=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$REVOKE_EMAIL\",\"password\":\"$REVOKE_PASS\"}" | jq -r '.data.refreshToken // empty')
[ -n "$NEW_REFRESH" ] || fail "no refresh token from the login after the reset"
NEW_REFRESH_CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$GW/api/auth/refresh" -H "Refresh-Token: $NEW_REFRESH")
[ "$NEW_REFRESH_CODE" = "200" ] || fail "a refresh token issued after the reset was refused (HTTP $NEW_REFRESH_CODE)"

say "login through frontend origin (browser path)"
FRONT_TOKEN=$(curl -fsS -X POST "$FRONTEND/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$RIDER_EMAIL\",\"password\":\"$PASS\"}" | jq -r '.data.accessToken')
[ -n "$FRONT_TOKEN" ] && [ "$FRONT_TOKEN" != "null" ] || fail "login via frontend origin"

say "rate limiter active through frontend origin"
RL_HEADER=$(curl -fsS -D - -o /dev/null "$FRONTEND/api/auth/profile/me" -H "Authorization: Bearer $RIDER_TOKEN" | grep -i '^x-ratelimit-remaining' | head -1 || true)
[ -n "$RL_HEADER" ] || fail "no X-RateLimit-Remaining header via frontend origin"

say "sockjs info through frontend origin"
curl -fsS "$FRONTEND/ws/notifications/info" | jq -e '.entropy' > /dev/null || fail "sockjs info endpoint"

say "websocket handshake through frontend origin"
WS_CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  "$FRONTEND/ws/notifications/000/e2e-session/websocket" || true)
[ "$WS_CODE" = "101" ] || fail "websocket handshake returned $WS_CODE, expected 101"

say "all service databases exist"
DBS=$(docker exec ride-hailing-postgres psql -U "${POSTGRES_USER:-postgres}" -d postgres -tAc "SELECT datname FROM pg_database")
for db in auth_db user_db ride_db pricing_db rating_db notification_db payment_db; do
  echo "$DBS" | grep -qx "$db" || fail "database $db missing"
done

say "google sign-in endpoint present (disabled without client id)"
GOOGLE_CODE=$(curl -s -o /tmp/e2e-google.json -w '%{http_code}' -X POST "$GW/api/auth/google" -H 'Content-Type: application/json' -d '{"idToken":"not-a-real-token"}')
if [ -n "${GOOGLE_CLIENT_ID:-}" ]; then
  [ "$GOOGLE_CODE" = "401" ] || fail "google endpoint with fake token returned $GOOGLE_CODE, expected 401"
else
  [ "$GOOGLE_CODE" = "503" ] || fail "google endpoint unconfigured returned $GOOGLE_CODE, expected 503"
  jq -e '.message | test("not configured")' /tmp/e2e-google.json > /dev/null || fail "google endpoint unconfigured message missing"
fi
say "rider profile: read, update, avatar"
PROFILE_NAME=$(curl -fsS "$GW/api/auth/profile/me" -H "Authorization: Bearer $RIDER_TOKEN" | jq -r '.data.name')
[ -n "$PROFILE_NAME" ] && [ "$PROFILE_NAME" != "null" ] || fail "profile read"

NEW_NAME="E2E Rider Updated"
UPDATED=$(curl -fsS -X PUT "$GW/api/auth/profile/me" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"name\":\"$NEW_NAME\",\"phone\":\"+201099040294\"}" | jq -r '.data.name')
[ "$UPDATED" = "$NEW_NAME" ] || fail "profile update"

printf 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' | base64 -d > /tmp/e2e-avatar.png
AVATAR_URL=$(curl -fsS -X POST "$GW/api/auth/profile/me/avatar" -H "Authorization: Bearer $RIDER_TOKEN" \
  -F "file=@/tmp/e2e-avatar.png;type=image/png" | jq -r '.data.avatarUrl')
[ -n "$AVATAR_URL" ] && [ "$AVATAR_URL" != "null" ] || fail "avatar upload"

RIDER_ID=$(curl -fsS "$GW/api/auth/profile/me" -H "Authorization: Bearer $RIDER_TOKEN" | jq -r '.data.id')
AVATAR_CT=$(curl -fsS -o /dev/null -w '%{content_type}' "$GW/api/auth/profile/avatar/$RIDER_ID" -H "Authorization: Bearer $RIDER_TOKEN")
[ "$AVATAR_CT" = "image/png" ] || fail "avatar fetch content-type $AVATAR_CT"

BAD_CT=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$GW/api/auth/profile/me/avatar" -H "Authorization: Bearer $RIDER_TOKEN" \
  -F "file=@scripts/e2e.sh;type=image/png")
[ "$BAD_CT" = "400" ] || fail "invalid avatar rejected with $BAD_CT, expected 400"

DRIVER_ID=$(echo "$DRIVER_TOKEN" | cut -d. -f2 | tr '_-' '/+' | { read p; pad=$(( (4 - ${#p} % 4) % 4 )); echo "$p$(printf '=%.0s' $(seq 1 $pad))"; } | base64 -d 2>/dev/null | jq -r .userId)
[ -n "$DRIVER_ID" ] || fail "driver id from JWT"

say "driver profile + online"
req -X POST "$GW/api/drivers" -H "Authorization: Bearer $DRIVER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"licenseNumber":"E2E-LIC-1","vehicle":{"vehicleType":"COMFORT","plateNumber":"E2E-111","make":"Toyota","model":"Corolla","color":"White","year":2021}}' > /dev/null || fail "create driver profile with vehicle"
MY_VT=$(req "$GW/api/drivers/me" -H "Authorization: Bearer $DRIVER_TOKEN" | jq -r '.data.vehicle.vehicleType')
[ "$MY_VT" = "COMFORT" ] || fail "driver profile vehicle type is '$MY_VT', expected COMFORT"
req -X PUT "$GW/api/drivers/me/online" -H "Authorization: Bearer $DRIVER_TOKEN" > /dev/null || fail "driver online"

say "driver location update"
req -X POST "$GW/api/location/update" -H "Authorization: Bearer $DRIVER_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"driverId\":\"$DRIVER_ID\",\"latitude\":30.0444,\"longitude\":31.2357}" > /dev/null || fail "location update"
sleep 2

say "second driver far outside the search radius"
DRIVER2_BODY=$(login_json "$DRIVER2_EMAIL") || fail "driver2 login"
DRIVER2_TOKEN=$(echo "$DRIVER2_BODY" | jq -r '.data.accessToken // empty')
DRIVER2_ID=$(echo "$DRIVER2_BODY" | jq -r '.data.userId // empty')
[ -n "$DRIVER2_TOKEN" ] && [ "$DRIVER2_TOKEN" != "null" ] || fail "driver2 login returned no token; body keys: $(echo "$DRIVER2_BODY" | jq -c 'keys' 2>/dev/null)"
[ -n "$DRIVER2_ID" ] && [ "$DRIVER2_ID" != "null" ] || fail "driver2 id missing in login response; data keys: $(echo "$DRIVER2_BODY" | jq -c '.data | keys' 2>/dev/null)"
req -X POST "$GW/api/drivers" -H "Authorization: Bearer $DRIVER2_TOKEN" -H 'Content-Type: application/json' \
  -d '{"licenseNumber":"E2E-LIC-2","vehicle":{"vehicleType":"MOTO","plateNumber":"E2E-222","make":"Honda","model":"CG","color":"Black","year":2020}}' > /dev/null || fail "create driver2 profile with vehicle"
req -X PUT "$GW/api/drivers/me/online" -H "Authorization: Bearer $DRIVER2_TOKEN" > /dev/null || fail "driver2 online"
req -X POST "$GW/api/location/update" -H "Authorization: Bearer $DRIVER2_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"driverId\":\"$DRIVER2_ID\",\"latitude\":29.0,\"longitude\":30.0}" > /dev/null || fail "driver2 location update"
sleep 2

say "promo code validates"
PROMO_VALID=$(req -X POST "$GW/api/pricing/promo/validate" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"code":"RIDE20"}' | jq -r '.data.valid')
[ "$PROMO_VALID" = "true" ] || fail "promo RIDE20 not valid"

say "fare estimate with vehicle type + promo"
EST=$(req -X POST "$GW/api/pricing/estimate" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"pickupLat":30.0444,"pickupLng":31.2357,"dropoffLat":30.0626,"dropoffLng":31.2497,"vehicleType":"COMFORT","promoCode":"RIDE20"}' \
  | jq -r '.data.estimatedMinFare')
[ -n "$EST" ] && [ "$EST" != "null" ] || fail "fare estimate"

say "tier estimates differ across vehicle types"
TIER_MINS=$(for VT in MOTO STANDARD COMFORT XL PREMIUM; do
  curl -fsS -X POST "$GW/api/pricing/estimate" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
    -d "{\"pickupLat\":30.0444,\"pickupLng\":31.2357,\"dropoffLat\":30.0626,\"dropoffLng\":31.2497,\"vehicleType\":\"$VT\"}" \
    | jq -r '.data.estimatedMinFare'
done)
DISTINCT=$(echo "$TIER_MINS" | sort -u | wc -l | tr -d ' ')
[ "$DISTINCT" -ge 4 ] || fail "tier estimates not distinct (got $DISTINCT distinct of 5): $(echo $TIER_MINS | tr '\n' ' ')"
MOTO_MIN=$(echo "$TIER_MINS" | sed -n 1p)
PREMIUM_MIN=$(echo "$TIER_MINS" | sed -n 5p)
awk "BEGIN{exit !($PREMIUM_MIN > $MOTO_MIN)}" || fail "PREMIUM min ($PREMIUM_MIN) should exceed MOTO min ($MOTO_MIN)"

say "map route via frontend origin (as the browser calls it)"
ROUTE_KM=$(req -X POST "$FRONTEND/api/maps/route" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"pickupLat":30.0444,"pickupLng":31.2357,"dropoffLat":30.0626,"dropoffLng":31.2497}' | jq -r '(.data.route // .route).distanceKm')
[ -n "$ROUTE_KM" ] && [ "$ROUTE_KM" != "null" ] || fail "map route via frontend origin"

say "place search via frontend origin (real geocoder, biased to the rider's area)"
SEARCH=$(req -G "$FRONTEND/api/maps/search" -H "Authorization: Bearer $RIDER_TOKEN" \
  --data-urlencode "q=Tahrir" --data-urlencode "limit=5" --data-urlencode "lat=30.0444" --data-urlencode "lng=31.2357")
echo "$SEARCH" | jq -e '(.results // .data.results) | length > 0' > /dev/null || fail "place search returned no results: $SEARCH"
echo "$SEARCH" | jq -e '(.results // .data.results)[0] | (.lat > 29 and .lat < 32 and .lng > 30 and .lng < 33)' > /dev/null \
  || fail "place search first result is not near Cairo (bias broken): $(echo "$SEARCH" | jq -c '(.results // .data.results)[0]')"

say "fare estimate with route distance via frontend origin"
req -X POST "$FRONTEND/api/pricing/estimate" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"pickupLat\":30.0444,\"pickupLng\":31.2357,\"dropoffLat\":30.0626,\"dropoffLng\":31.2497,\"vehicleType\":\"STANDARD\",\"distanceKm\":$ROUTE_KM,\"durationMin\":11}" \
  | jq -e '.data.estimatedMinFare' > /dev/null || fail "estimate with route distance"

say "ride-service reachable through the gateway (discovery can lag behind health)"
for i in $(seq 1 30); do
  PROBE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$GW/api/rides/request" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
    -d '{"pickupLat":30.0444,"pickupLng":31.2357,"dropoffLat":30.0626,"dropoffLng":31.2497,"vehicleType":"SPACESHIP"}')
  [ "$PROBE" = "400" ] && break
  sleep 2
done
[ "$PROBE" = "400" ] || fail "ride-service not reachable through gateway after 60s (last status $PROBE)"

say "vehicle matching: no MOTO driver nearby, so a MOTO request is refused"
MOTO_CODE=$(curl -s -o /tmp/moto-req.json -w '%{http_code}' -X POST "$GW/api/rides/request" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"pickupLat":30.0444,"pickupLng":31.2357,"dropoffLat":30.0626,"dropoffLng":31.2497,"searchRadiusKm":10,"vehicleType":"MOTO"}')
[ "$MOTO_CODE" = "503" ] || fail "MOTO request should be refused (no MOTO driver near pickup), got $MOTO_CODE: $(cat /tmp/moto-req.json)"

say "vehicle matching: invalid vehicle type is rejected"
BAD_VT=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$GW/api/rides/request" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"pickupLat":30.0444,"pickupLng":31.2357,"dropoffLat":30.0626,"dropoffLng":31.2497,"vehicleType":"SPACESHIP"}')
[ "$BAD_VT" = "400" ] || fail "unknown vehicle type returned $BAD_VT, expected 400"

say "rider requests ride (COMFORT tier)"
RIDE_ID=$(req -X POST "$GW/api/rides/request" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"pickupLat":30.0444,"pickupLng":31.2357,"dropoffLat":30.0626,"dropoffLng":31.2497,"searchRadiusKm":10,"vehicleType":"COMFORT"}' \
  | jq -r '.data.id')
[ -n "$RIDE_ID" ] && [ "$RIDE_ID" != "null" ] || fail "ride request"

say "dispatch: nearby driver sees the pending offer"
PENDING=$(req "$GW/api/rides/driver/$DRIVER_ID/pending" -H "Authorization: Bearer $DRIVER_TOKEN")
echo "$PENDING" | jq -e --arg r "$RIDE_ID" '[.data[]?.id] | index($r) != null' > /dev/null || fail "ride not in driver pending offers"

say "dispatch: far-away driver got no offer and cannot accept"
PENDING2=$(req "$GW/api/rides/driver/$DRIVER2_ID/pending" -H "Authorization: Bearer $DRIVER2_TOKEN")
echo "$PENDING2" | jq -e --arg r "$RIDE_ID" '[.data[]?.id] | index($r) == null' > /dev/null || fail "far driver wrongly offered the ride"
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
[ "$(code -X PUT "$GW/api/rides/$RIDE_ID/accept" -H "Authorization: Bearer $DRIVER2_TOKEN" -H 'Content-Type: application/json' -d "{\"driverId\":\"$DRIVER2_ID\"}")" = "403" ] || fail "non-offered driver accepted the ride"

say "authorization: rider cannot act as the driver"
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
[ "$(code -X PUT "$GW/api/rides/$RIDE_ID/accept" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' -d "{\"driverId\":\"$DRIVER_ID\"}")" = "403" ] || fail "rider accepted as driver"
[ "$(code -X PUT "$GW/api/rides/$RIDE_ID/start" -H "Authorization: Bearer $RIDER_TOKEN")" = "403" ] || fail "rider started ride"
[ "$(code "$GW/api/rides/driver/$DRIVER_ID/history" -H "Authorization: Bearer $RIDER_TOKEN")" = "403" ] || fail "rider read driver history"

say "rider lists offers (jwt user id resolved)"
req "$FRONTEND/api/rides/$RIDE_ID/offers" -H "Authorization: Bearer $RIDER_TOKEN" | jq -e ".success == true" > /dev/null || fail "rider list offers"

say "driver accepts"
req -X PUT "$GW/api/rides/$RIDE_ID/accept" -H "Authorization: Bearer $DRIVER_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"driverId\":\"$DRIVER_ID\"}" > /dev/null || fail "accept"

say "start + breadcrumbs + complete"
req -X PUT "$GW/api/rides/$RIDE_ID/start" -H "Authorization: Bearer $DRIVER_TOKEN" > /dev/null || fail "start"

req -X POST "$GW/api/rides/$RIDE_ID/breadcrumbs" -H "Authorization: Bearer $DRIVER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"lat":30.0450,"lng":31.2360}' > /dev/null || fail "breadcrumb 1"
sleep 1
req -X POST "$GW/api/rides/$RIDE_ID/breadcrumbs" -H "Authorization: Bearer $DRIVER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"lat":30.0500,"lng":31.2400}' > /dev/null || fail "breadcrumb 2"

TRAIL_COUNT=$(req "$GW/api/rides/$RIDE_ID/trail" -H "Authorization: Bearer $RIDER_TOKEN" | jq -r '.data.pointCount')
[ "$TRAIL_COUNT" = "2" ] || fail "trail has $TRAIL_COUNT points, expected 2"

req -X PUT "$GW/api/rides/$RIDE_ID/complete" -H "Authorization: Bearer $DRIVER_TOKEN" > /dev/null || fail "complete"

say "payment created from Kafka event"
PAYMENT_ID=""
for i in $(seq 1 30); do
  PAYMENT_ID=$(curl -fsS "$GW/api/payments/me" -H "Authorization: Bearer $RIDER_TOKEN" \
    | jq -r --arg r "$RIDE_ID" '[.data.content[] | select(.rideId == $r)][0].id // empty')
  [ -n "$PAYMENT_ID" ] && break
  sleep 2
done
[ -n "$PAYMENT_ID" ] || fail "no payment for ride"

say "payment config endpoint"
GATEWAY=$(curl -fsS "$GW/api/payments/config" -H "Authorization: Bearer $RIDER_TOKEN" | jq -r '.data.gateway')
[ "$GATEWAY" = "simulated" ] || fail "expected simulated gateway in CI, got $GATEWAY"

say "stripe webhook route is public at the gateway (signature-verified, not JWT)"
WEBHOOK_CODE=$(curl -s -o /tmp/e2e-webhook.json -w '%{http_code}' -X POST "$GW/api/payments/webhook" -H 'Content-Type: application/json' -d '{}')
if [ -n "${STRIPE_SECRET_KEY:-}" ]; then
  [ "$WEBHOOK_CODE" = "400" ] || fail "webhook without signature returned $WEBHOOK_CODE, expected 400"
else
  [ "$WEBHOOK_CODE" = "404" ] || [ "$WEBHOOK_CODE" = "405" ] || fail "webhook (controller off) returned $WEBHOOK_CODE, expected 404/405 unauthenticated pass-through"
fi

say "charge + confirm (simulated)"
CHARGE_GW=$(curl -fsS -X POST "$GW/api/payments/$PAYMENT_ID/charge" -H "Authorization: Bearer $RIDER_TOKEN" | jq -r '.data.gateway')
[ "$CHARGE_GW" = "simulated" ] || fail "expected simulated charge gateway, got $CHARGE_GW"
req -X POST "$GW/api/payments/$PAYMENT_ID/confirm-simulated" -H "Authorization: Bearer $RIDER_TOKEN" > /dev/null || fail "confirm"

say "rider rates driver (via frontend origin)"
RATE_OK=$(curl -fsS -X POST "$FRONTEND/api/ratings" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"rideId\":\"$RIDE_ID\",\"rateeId\":\"$DRIVER_ID\",\"rateeType\":\"DRIVER\",\"rating\":5,\"comment\":\"smooth ride\"}" | jq -r '.success')
[ "$RATE_OK" = "true" ] || fail "rider rating submit"

say "driver rates rider"
RATE_OK2=$(curl -fsS -X POST "$GW/api/ratings" -H "Authorization: Bearer $DRIVER_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"rideId\":\"$RIDE_ID\",\"rateeId\":\"$RIDER_ID\",\"rateeType\":\"RIDER\",\"rating\":4,\"comment\":\"punctual\"}" | jq -r '.success')
[ "$RATE_OK2" = "true" ] || fail "driver rating submit"

say "duplicate rating rejected"
DUP=$(curl -fsS -X POST "$GW/api/ratings" -H "Authorization: Bearer $RIDER_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"rideId\":\"$RIDE_ID\",\"rateeId\":\"$DRIVER_ID\",\"rateeType\":\"DRIVER\",\"rating\":1}" | jq -r '.message')
echo "$DUP" | grep -qi 'already rated' || fail "duplicate rating not rejected (got: $DUP)"

say "driver rating summary reflects ride"
AVG=$(curl -fsS "$GW/api/ratings/summary/$DRIVER_ID?type=DRIVER" -H "Authorization: Bearer $RIDER_TOKEN" | jq -r '.data.averageScore')
awk "BEGIN{exit !($AVG >= 4.9 && $AVG <= 5.1)}" || fail "driver average $AVG, expected 5.0"

say "trip receipt"
RECEIPT=$(curl -fsS "$GW/api/payments/ride/$RIDE_ID/receipt" -H "Authorization: Bearer $RIDER_TOKEN" | jq -r '.data.receiptNumber')
echo "$RECEIPT" | grep -q "^RCT-" || fail "receipt missing, got $RECEIPT"

say "payment email delivered"
EMAIL_OK=""
for i in $(seq 1 30); do
  EMAIL_OK=$(curl -fsS "$MAILHOG/api/v2/messages?limit=50"     | jq -r --arg to "$RIDER_EMAIL" '[.items[] | select(.To[0].Mailbox + "@" + .To[0].Domain == $to) | select(.Content.Headers.Subject[0] | contains("Payment successful"))] | length' || echo 0)
  [ "$EMAIL_OK" != "0" ] && break
  sleep 2
done
[ "$EMAIL_OK" != "0" ] || fail "no payment confirmation email for $RIDER_EMAIL"

say "notifications delivered"
UNREAD=""
for i in $(seq 1 30); do
  UNREAD=$(curl -fsS "$GW/api/notifications/me/unread-count" -H "Authorization: Bearer $RIDER_TOKEN" | jq -r '.data')
  [ "$UNREAD" != "0" ] && [ -n "$UNREAD" ] && break
  sleep 2
done
[ "$UNREAD" != "0" ] || fail "rider has no notifications"

say "driver earnings endpoint"
curl -fsS "$GW/api/payments/earnings/me/daily" -H "Authorization: Bearer $DRIVER_TOKEN" \
  | jq -e '.success == true' > /dev/null || fail "driver earnings endpoint"

say "driver goes offline and leaves the location index"
req -X PUT "$FRONTEND/api/drivers/me/offline" -H "Authorization: Bearer $DRIVER_TOKEN" -H 'Content-Type: application/json' -d '{}' > /dev/null || fail "driver offline"
req -X DELETE "$FRONTEND/api/location/$DRIVER_ID" -H "Authorization: Bearer $DRIVER_TOKEN" | jq -e '.success == true' > /dev/null || fail "driver location removal"

say "ride-service reached pricing-service with a valid token (no fallback fare)"
if docker logs ride-service 2>&1 | grep -q "Pricing service unavailable"; then fail "ride-service fell back to the default fare, pricing call was rejected"; fi

echo "E2E PASS: register -> verify -> login -> google-endpoint($GOOGLE_CODE) -> jwt(${ALG:-HS256}) -> driver online -> promo -> estimate -> ride(COMFORT) -> trail($TRAIL_COUNT) -> payment -> receipt($RECEIPT) -> payment email -> notifications (unread=$UNREAD) -> earnings -> reset-kills-old-sessions"

if [ -n "${E2E_TOKENS_FILE:-}" ]; then
  printf 'RIDER_TOKEN=%s\nDRIVER_TOKEN=%s\nDRIVER_ID=%s\n' "$RIDER_TOKEN" "$DRIVER_TOKEN" "$DRIVER_ID" > "$E2E_TOKENS_FILE"
fi
