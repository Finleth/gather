#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
docker compose up --build --wait --wait-timeout 180

echo "Checking the web app and API through their published ports"
curl -fsS "http://$(docker compose port web 3000)/" | grep -F 'Gather — Team Scheduler' >/dev/null
curl -fsS "http://$(docker compose port api 3001)/" | grep -F '"status":"ok"'

echo "Checking the migrated database through the API"
curl -fsS "http://$(docker compose port api 3001)/health/db" | grep -F '"status":"ok"'
