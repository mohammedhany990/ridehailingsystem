#!/usr/bin/env bash
set -euo pipefail

if [ -f .env ]; then
  set -a; . ./.env; set +a
fi

GW="${GW:-http://localhost:8888}"
MAILHOG="${MAILHOG:-http://localhost:8025}"
TS=$(date +%s)
PASS="Password123!"
BODY=/tmp/authz-body.json
FAILS=0

RIDER_A_EMAIL="authz_rider_a_${TS}@e2e.test"
RIDER_B_EMAIL="authz_rider_b_${TS}@e2e.test"
DRIVER_A_EMAIL="authz_driver_a_${TS}@e2e.test"
DRIVER_B_EMAIL="authz_driver_b_${TS}@e2e.test"

say() { echo "== $*"; }
fail() { echo "AUTHZ FAIL: $*" >&2; exit 1; }

register_and_verify() {
  local name="$1" email="$2" role="$3"
  say "register $role $email"
  local attempt
  for attempt in $(seq 1 12); do
    if curl -fsS -X POST "$GW/api/auth/register" -H 'Content-Type: application/json' \
      -d "{\"name\":\"$name\",\"email\":\"$email\",\"phone\":\"01000000000\",\"password\":\"$PASS\",\"role\":\"$role\"}" > /dev/null; then
      break
    fi
    [ "$attempt" = "12" ] && fail "register $role $email"
    sleep 5
  done
  local otp=""
  local i
  for i in $(seq 1 30); do
    local msg body cte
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
  [ -n "$otp" ] || fail "no OTP mail for $email"
  curl -fsS -X POST "$GW/api/auth/verify-email" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$email\",\"otp\":\"$otp\"}" > /dev/null || fail "verify-email $role $email"
}

login() {
  local attempt body
  for attempt in $(seq 1 6); do
    if body=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' \
      -d "{\"email\":\"$1\",\"password\":\"$PASS\"}"); then
      echo "$body" | jq -r '.data.accessToken // empty'
      return 0
    fi
    sleep 5
  done
  return 1
}

code() { curl -s --max-time 25 -o "$BODY" -w '%{http_code}' "$@"; }

expect() {
  local want="$1" label="$2"
  shift 2
  local got
  got=$(code "$@")
  if [ "$got" = "$want" ]; then
    echo "PASS $label -> $got"
  else
    echo "FAIL $label -> $got (expected $want): $(head -c 240 "$BODY")"
    FAILS=$((FAILS + 1))
  fi
}

register_and_verify "Authz Rider A" "$RIDER_A_EMAIL" RIDER
register_and_verify "Authz Rider B" "$RIDER_B_EMAIL" RIDER
register_and_verify "Authz Driver A" "$DRIVER_A_EMAIL" DRIVER
register_and_verify "Authz Driver B" "$DRIVER_B_EMAIL" DRIVER

A_TOKEN=$(login "$RIDER_A_EMAIL"); [ -n "$A_TOKEN" ] || fail "rider A login"
B_TOKEN=$(login "$RIDER_B_EMAIL"); [ -n "$B_TOKEN" ] || fail "rider B login"
DA_BODY=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$DRIVER_A_EMAIL\",\"password\":\"$PASS\"}")
DB_BODY=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' -d "{\"email\":\"$DRIVER_B_EMAIL\",\"password\":\"$PASS\"}")
DA_TOKEN=$(echo "$DA_BODY" | jq -r '.data.accessToken // empty'); [ -n "$DA_TOKEN" ] || fail "driver A login"
DB_TOKEN=$(echo "$DB_BODY" | jq -r '.data.accessToken // empty'); [ -n "$DB_TOKEN" ] || fail "driver B login"
DA_ID=$(echo "$DA_BODY" | jq -r '.data.userId // empty'); [ -n "$DA_ID" ] || fail "driver A id"
A_ID=$(curl -fsS "$GW/api/auth/profile/me" -H "Authorization: Bearer $A_TOKEN" | jq -r '.data.id')
B_ID=$(curl -fsS "$GW/api/auth/profile/me" -H "Authorization: Bearer $B_TOKEN" | jq -r '.data.id')

say "driver A: profile, vehicle, online, location"
curl -fsS -X POST "$GW/api/drivers" -H "Authorization: Bearer $DA_TOKEN" -H 'Content-Type: application/json' \
  -d '{"licenseNumber":"AUTHZ-A-1","vehicle":{"vehicleType":"COMFORT","plateNumber":"AUTHZ-111","make":"Toyota","model":"Corolla","color":"White","year":2021}}' > /dev/null \
  || fail "driver A profile"
curl -fsS -X PUT "$GW/api/drivers/me/online" -H "Authorization: Bearer $DA_TOKEN" > /dev/null || fail "driver A online"
curl -fsS -X POST "$GW/api/location/update" -H "Authorization: Bearer $DA_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"driverId\":\"$DA_ID\",\"latitude\":31.2005,\"longitude\":29.9190}" > /dev/null || fail "driver A location"

say "driver B: profile, online, parked far away"
curl -fsS -X POST "$GW/api/drivers" -H "Authorization: Bearer $DB_TOKEN" -H 'Content-Type: application/json' \
  -d '{"licenseNumber":"AUTHZ-B-1","vehicle":{"vehicleType":"MOTO","plateNumber":"AUTHZ-222","make":"Honda","model":"CG","color":"Black","year":2020}}' > /dev/null \
  || fail "driver B profile"
curl -fsS -X PUT "$GW/api/drivers/me/online" -H "Authorization: Bearer $DB_TOKEN" > /dev/null || fail "driver B online"
curl -fsS -X POST "$GW/api/location/update" -H "Authorization: Bearer $DB_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"driverId\":\"$(echo "$DB_BODY" | jq -r '.data.userId')\",\"latitude\":30.0,\"longitude\":31.0}" > /dev/null || fail "driver B location"
sleep 2

say "rider A rides with driver A: request, accept, start, complete, pay"
RIDE_ID=$(curl -fsS -X POST "$GW/api/rides/request" -H "Authorization: Bearer $A_TOKEN" -H 'Content-Type: application/json' \
  -d '{"pickupLat":31.2001,"pickupLng":29.9187,"dropoffLat":31.2150,"dropoffLng":29.9300,"searchRadiusKm":10,"vehicleType":"COMFORT"}' \
  | jq -r '.data.id')
[ -n "$RIDE_ID" ] && [ "$RIDE_ID" != "null" ] || fail "rider A ride request"
curl -fsS -X PUT "$GW/api/rides/$RIDE_ID/accept" -H "Authorization: Bearer $DA_TOKEN" -H 'Content-Type: application/json' \
  -d "{\"driverId\":\"$DA_ID\"}" > /dev/null || fail "driver A accept"
curl -fsS -X PUT "$GW/api/rides/$RIDE_ID/start" -H "Authorization: Bearer $DA_TOKEN" > /dev/null || fail "driver A start"
curl -fsS -X POST "$GW/api/rides/$RIDE_ID/breadcrumbs" -H "Authorization: Bearer $DA_TOKEN" -H 'Content-Type: application/json' \
  -d '{"lat":31.2010,"lng":29.9192}' > /dev/null || fail "driver A breadcrumb"
curl -fsS -X PUT "$GW/api/rides/$RIDE_ID/complete" -H "Authorization: Bearer $DA_TOKEN" > /dev/null || fail "driver A complete"

PAYMENT_ID=""
for i in $(seq 1 30); do
  PAYMENT_ID=$(curl -fsS "$GW/api/payments/me" -H "Authorization: Bearer $A_TOKEN" \
    | jq -r --arg r "$RIDE_ID" '[.data.content[] | select(.rideId == $r)][0].id // empty')
  [ -n "$PAYMENT_ID" ] && break
  sleep 2
done
[ -n "$PAYMENT_ID" ] || fail "no payment for rider A's ride"
curl -fsS -X POST "$GW/api/payments/$PAYMENT_ID/charge" -H "Authorization: Bearer $A_TOKEN" > /dev/null || fail "rider A charge"
curl -fsS -X POST "$GW/api/payments/$PAYMENT_ID/confirm-simulated" -H "Authorization: Bearer $A_TOKEN" > /dev/null || fail "rider A confirm"

say "positive control: the owner and the assigned driver can read what is theirs"
expect 200 "rider A reads her own ride" "$GW/api/rides/$RIDE_ID" -H "Authorization: Bearer $A_TOKEN"
expect 200 "driver A reads the same ride" "$GW/api/rides/$RIDE_ID" -H "Authorization: Bearer $DA_TOKEN"
expect 200 "rider A reads her own receipt" "$GW/api/payments/ride/$RIDE_ID/receipt" -H "Authorization: Bearer $A_TOKEN"
expect 200 "driver A reads the same receipt" "$GW/api/payments/ride/$RIDE_ID/receipt" -H "Authorization: Bearer $DA_TOKEN"
expect 200 "rider A reads her own trail" "$GW/api/rides/$RIDE_ID/trail" -H "Authorization: Bearer $A_TOKEN"

say "another rider against rider A's ride, receipt and payment"
expect 404 "rider B reads rider A's ride" "$GW/api/rides/$RIDE_ID" -H "Authorization: Bearer $B_TOKEN"
expect 404 "rider B reads rider A's driver card" "$GW/api/rides/$RIDE_ID/driver" -H "Authorization: Bearer $B_TOKEN"
expect 404 "rider B reads rider A's trail" "$GW/api/rides/$RIDE_ID/trail" -H "Authorization: Bearer $B_TOKEN"
expect 403 "rider B cancels rider A's ride" -X PUT "$GW/api/rides/$RIDE_ID/cancel" -H "Authorization: Bearer $B_TOKEN" -H 'Content-Type: application/json' -d '{"cancelledBy":"RIDER","reason":"not mine"}'
expect 403 "rider B starts rider A's ride" -X PUT "$GW/api/rides/$RIDE_ID/start" -H "Authorization: Bearer $B_TOKEN"
expect 403 "rider B completes rider A's ride" -X PUT "$GW/api/rides/$RIDE_ID/complete" -H "Authorization: Bearer $B_TOKEN"
expect 403 "rider B ends rider A's ride early" -X PUT "$GW/api/rides/$RIDE_ID/end-early" -H "Authorization: Bearer $B_TOKEN" -H 'Content-Type: application/json' -d '{"reason":"not mine"}'
expect 403 "rider B records a breadcrumb on rider A's ride" -X POST "$GW/api/rides/$RIDE_ID/breadcrumbs" -H "Authorization: Bearer $B_TOKEN" -H 'Content-Type: application/json' -d '{"lat":31.21,"lng":29.93}'
expect 403 "rider B lists the fare offers on rider A's ride" "$GW/api/rides/$RIDE_ID/offers" -H "Authorization: Bearer $B_TOKEN"
expect 403 "rider B counters the fare on rider A's ride" -X PUT "$GW/api/rides/$RIDE_ID/proposed-fare" -H "Authorization: Bearer $B_TOKEN" -H 'Content-Type: application/json' -d '{"amount":10}'
expect 404 "rider B reads rider A's payment" "$GW/api/payments/$PAYMENT_ID" -H "Authorization: Bearer $B_TOKEN"
expect 404 "rider B reads rider A's receipt" "$GW/api/payments/ride/$RIDE_ID/receipt" -H "Authorization: Bearer $B_TOKEN"
expect 404 "rider B charges rider A's payment" -X POST "$GW/api/payments/$PAYMENT_ID/charge" -H "Authorization: Bearer $B_TOKEN"
expect 404 "rider B confirms rider A's payment" -X POST "$GW/api/payments/$PAYMENT_ID/confirm-simulated" -H "Authorization: Bearer $B_TOKEN"
expect 404 "rider B refreshes rider A's payment" -X POST "$GW/api/payments/$PAYMENT_ID/refresh-status" -H "Authorization: Bearer $B_TOKEN"
expect 403 "rider B reads driver A's ride history" "$GW/api/rides/driver/$DA_ID/history" -H "Authorization: Bearer $B_TOKEN"
expect 403 "rider B reads driver A's pending offers" "$GW/api/rides/driver/$DA_ID/pending" -H "Authorization: Bearer $B_TOKEN"

say "another driver against driver A's ride, offers and location"
expect 403 "driver B accepts rider A's ride" -X PUT "$GW/api/rides/$RIDE_ID/accept" -H "Authorization: Bearer $DB_TOKEN" -H 'Content-Type: application/json' -d "{\"driverId\":\"$(echo "$DB_BODY" | jq -r '.data.userId')\"}"
expect 403 "driver B records a breadcrumb on rider A's ride" -X POST "$GW/api/rides/$RIDE_ID/breadcrumbs" -H "Authorization: Bearer $DB_TOKEN" -H 'Content-Type: application/json' -d '{"lat":31.21,"lng":29.93}'
expect 403 "driver B reads driver A's ride history" "$GW/api/rides/driver/$DA_ID/history" -H "Authorization: Bearer $DB_TOKEN"
expect 403 "driver B reads driver A's pending offers" "$GW/api/rides/driver/$DA_ID/pending" -H "Authorization: Bearer $DB_TOKEN"
expect 403 "driver B moves driver A on the map" -X POST "$GW/api/location/update" -H "Authorization: Bearer $DB_TOKEN" -H 'Content-Type: application/json' -d "{\"driverId\":\"$DA_ID\",\"latitude\":30.9,\"longitude\":31.9}"
expect 403 "driver B sends driver A's heartbeat" -X POST "$GW/api/location/heartbeat/$DA_ID" -H "Authorization: Bearer $DB_TOKEN"
expect 403 "driver B reads driver A's location history" "$GW/api/location/$DA_ID/history" -H "Authorization: Bearer $DB_TOKEN"
expect 403 "driver B removes driver A from the map" -X DELETE "$GW/api/location/$DA_ID" -H "Authorization: Bearer $DB_TOKEN"
expect 200 "driver A still moves herself on the map" -X POST "$GW/api/location/update" -H "Authorization: Bearer $DA_TOKEN" -H 'Content-Type: application/json' -d "{\"driverId\":\"$DA_ID\",\"latitude\":31.2005,\"longitude\":29.9190}"

say "earnings answer only for the token's own driver"
D_TRIPS=$(curl -fsS "$GW/api/earnings/summary" -H "Authorization: Bearer $DA_TOKEN" | jq -r '.data.totals.trips')
B_TRIPS=$(curl -fsS "$GW/api/earnings/summary" -H "Authorization: Bearer $B_TOKEN" | jq -r '.data.totals.trips')
B_GROSS=$(curl -fsS "$GW/api/earnings/summary" -H "Authorization: Bearer $B_TOKEN" | jq -r '.data.totals.grossEarnings')
[ "$D_TRIPS" -ge 1 ] || { echo "FAIL driver A earnings show no trips ($D_TRIPS)"; FAILS=$((FAILS + 1)); }
[ "$B_TRIPS" = "0" ] || { echo "FAIL rider B's earnings show $B_TRIPS trips"; FAILS=$((FAILS + 1)); }
[ "$B_GROSS" = "0" ] || [ "$B_GROSS" = "0.00" ] || [ "$B_GROSS" = "0.0" ] || { echo "FAIL rider B's earnings show gross $B_GROSS"; FAILS=$((FAILS + 1)); }
echo "earnings: driver A trips=$D_TRIPS, rider B trips=$B_TRIPS gross=$B_GROSS"

say "the payments list answers only for the token's own rider"
A_PAY_LIST=$(curl -fsS "$GW/api/payments/me?page=0&size=50" -H "Authorization: Bearer $A_TOKEN")
B_PAY_LIST=$(curl -fsS "$GW/api/payments/me?page=0&size=50" -H "Authorization: Bearer $B_TOKEN")
A_HAS_OWN=$(echo "$A_PAY_LIST" | jq -r --arg id "$PAYMENT_ID" '[.data.content[] | select(.id == $id)] | length')
B_HAS_OTHER=$(echo "$B_PAY_LIST" | jq -r --arg id "$PAYMENT_ID" '[.data.content[] | select(.id == $id)] | length')
B_FOREIGN=$(echo "$B_PAY_LIST" | jq -r --arg me "$B_ID" '[.data.content[] | select(.riderId != $me)] | length')
[ "$A_HAS_OWN" = "1" ] || { echo "FAIL rider A's payments list does not carry her own payment ($A_HAS_OWN)"; FAILS=$((FAILS + 1)); }
[ "$B_HAS_OTHER" = "0" ] || { echo "FAIL rider B's payments list carries rider A's payment ($B_HAS_OTHER)"; FAILS=$((FAILS + 1)); }
[ "$B_FOREIGN" = "0" ] || { echo "FAIL rider B's payments list carries $B_FOREIGN rows that are not hers"; FAILS=$((FAILS + 1)); }
echo "payments list: rider A carries her own payment, rider B carries none of A's and no foreign rows"

say "notifications: another user's notification is neither listed nor markable"
NOTIF_ID=""
for i in $(seq 1 30); do
  NOTIF_ID=$(curl -fsS "$GW/api/notifications/me" -H "Authorization: Bearer $A_TOKEN" | jq -r '(.data.content // .data)[0].id // empty')
  [ -n "$NOTIF_ID" ] && break
  sleep 2
done
if [ -n "$NOTIF_ID" ]; then
  expect 404 "rider B marks rider A's notification read" -X PUT "$GW/api/notifications/$NOTIF_ID/read" -H "Authorization: Bearer $B_TOKEN"
  B_LIST=$(curl -fsS "$GW/api/notifications/me" -H "Authorization: Bearer $B_TOKEN")
  if echo "$B_LIST" | jq -e --arg n "$NOTIF_ID" '[(.data.content // .data)[]?.id] | index($n) == null' > /dev/null; then
    echo "PASS rider B's notification list does not contain rider A's notification"
  else
    echo "FAIL rider B's notification list contains rider A's notification"
    FAILS=$((FAILS + 1))
  fi
else
  echo "FAIL rider A has no notification to test with"
  FAILS=$((FAILS + 1))
fi

say "admin surfaces are closed to both riders and drivers"
expect 403 "rider A lists every ride as admin" "$GW/api/rides/admin/rides" -H "Authorization: Bearer $A_TOKEN"
expect 403 "driver A reads admin ride stats" "$GW/api/rides/admin/stats" -H "Authorization: Bearer $DA_TOKEN"
expect 403 "rider A reads admin money stats" "$GW/api/payments/admin/stats" -H "Authorization: Bearer $A_TOKEN"
expect 403 "driver A lists every payment as admin" "$GW/api/payments/admin/payments" -H "Authorization: Bearer $DA_TOKEN"

say "cross-user rating is refused"
expect 403 "rider B rates driver A on rider A's ride" -X POST "$GW/api/ratings" -H "Authorization: Bearer $B_TOKEN" -H 'Content-Type: application/json' -d "{\"rideId\":\"$RIDE_ID\",\"rateeId\":\"$DA_ID\",\"rateeType\":\"DRIVER\",\"rating\":5}"
expect 200 "rider A rates driver A on her own ride" -X POST "$GW/api/ratings" -H "Authorization: Bearer $A_TOKEN" -H 'Content-Type: application/json' -d "{\"rideId\":\"$RIDE_ID\",\"rateeId\":\"$DA_ID\",\"rateeType\":\"DRIVER\",\"rating\":5}"

say "a password reset kills the old token at the gateway and on a service's own port"
# The gateway refuses a revoked token, but every service also verifies tokens itself. A service's own
# published port is the path that would bypass the gateway, so the refusal is proved there too.
RIDE_PORT="${RIDE_PORT:-http://localhost:8083}"
NEW_PASS="Password456!"
curl -fsS -X POST "$GW/api/auth/forgot-password" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$RIDER_A_EMAIL\"}" > /dev/null || fail "forgot-password for rider A"
RESET_OTP=""
for i in $(seq 1 30); do
  msg=$(curl -fsS "$MAILHOG/api/v2/messages?limit=50" \
    | jq -c --arg to "$RIDER_A_EMAIL" '[.items[] | select(.To[0].Mailbox + "@" + .To[0].Domain == $to)][0] // empty' || true)
  if [ -n "$msg" ]; then
    cte=$(echo "$msg" | jq -r '.Content.Headers["Content-Transfer-Encoding"][0] // ""' | tr '[:upper:]' '[:lower:]')
    body=$(echo "$msg" | jq -r '.Content.Body // ""')
    if [ "$cte" = "base64" ]; then
      body=$(echo "$body" | tr -d '\r\n' | base64 -d 2>/dev/null || true)
    else
      body=$(echo "$body" | sed 's/=\r\n//g; s/=\n//g')
    fi
    RESET_OTP=$(echo "$body" | grep -oE 'id="otp-code">[0-9]{6}<' | grep -oE '[0-9]{6}' | head -1 || true)
    [ -z "$RESET_OTP" ] && RESET_OTP=$(echo "$body" | grep -oE '<td[^>]*>[0-9]{6}</td>' | grep -oE '[0-9]{6}' | head -1 || true)
    [ -z "$RESET_OTP" ] && RESET_OTP=$(echo "$body" | grep -oE '<h1>[0-9]{6}</h1>' | grep -oE '[0-9]{6}' | head -1 || true)
  fi
  [ -n "$RESET_OTP" ] && break
  sleep 2
done
[ -n "$RESET_OTP" ] || fail "no reset OTP for rider A"
sleep 1
curl -fsS -X POST "$GW/api/auth/reset-password" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$RIDER_A_EMAIL\",\"otp\":\"$RESET_OTP\",\"newPassword\":\"$NEW_PASS\"}" > /dev/null \
  || fail "reset-password for rider A"

expect 401 "rider A's pre-reset token is refused at the gateway" "$GW/api/rides/$RIDE_ID" -H "Authorization: Bearer $A_TOKEN"
DIRECT_OLD=$(curl -s -o "$BODY" -w '%{http_code}' "$RIDE_PORT/api/rides/$RIDE_ID" -H "Authorization: Bearer $A_TOKEN")
if [ "$DIRECT_OLD" = "401" ]; then
  echo "PASS rider A's pre-reset token is refused on the ride service's own port -> $DIRECT_OLD"
else
  echo "FAIL rider A's pre-reset token is refused on the ride service's own port -> $DIRECT_OLD (expected 401): $(head -c 240 "$BODY")"
  FAILS=$((FAILS + 1))
fi

A2_TOKEN=$(curl -fsS -X POST "$GW/api/auth/login" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$RIDER_A_EMAIL\",\"password\":\"$NEW_PASS\"}" | jq -r '.data.accessToken // empty')
[ -n "$A2_TOKEN" ] || fail "login with the new password for rider A"
expect 200 "a token minted after the reset still reads the ride at the gateway" "$GW/api/rides/$RIDE_ID" -H "Authorization: Bearer $A2_TOKEN"
DIRECT_NEW=$(curl -s -o "$BODY" -w '%{http_code}' "$RIDE_PORT/api/rides/$RIDE_ID" -H "Authorization: Bearer $A2_TOKEN")
if [ "$DIRECT_NEW" = "200" ]; then
  echo "PASS a token minted after the reset still reads the ride on the ride service's own port -> $DIRECT_NEW"
else
  echo "FAIL a token minted after the reset still reads the ride on the ride service's own port -> $DIRECT_NEW (expected 200): $(head -c 240 "$BODY")"
  FAILS=$((FAILS + 1))
fi

if [ "$FAILS" -ne 0 ]; then
  echo "AUTHZ MATRIX FAIL: $FAILS check(s) did not hold"
  exit 1
fi
echo "AUTHZ MATRIX PASS: every cross-user attempt was refused where it had to be, and every owner still got their own data"
