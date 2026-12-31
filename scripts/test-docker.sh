#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
docker compose up --build --wait --wait-timeout 180

echo "Checking the web app and API through their published ports"
curl -fsS "http://$(docker compose port web 3000)/" | grep -F 'Gather — Team Scheduler' >/dev/null
curl -fsS "http://$(docker compose port api 3001)/" | grep -F '"status":"ok"'

echo "Checking the migrated database through the API"
curl -fsS "http://$(docker compose port api 3001)/health/db" | grep -F '"status":"ok"'

echo "Checking API watch mode dependencies"
docker compose exec -T api ps --version

echo "Checking the account API through the web proxy"
status=$(curl -sS -o /dev/null -w '%{http_code}' "http://$(docker compose port web 3000)/api/me")
test "$status" = 401

echo "Checking the service worker against the local source"
worker=$(curl -fsS "http://$(docker compose port web 3000)/sw.js")
if [ "$worker" != "$(cat apps/web/public/sw.js)" ]; then
  echo "The web container is serving a stale service worker." >&2
  exit 1
fi
