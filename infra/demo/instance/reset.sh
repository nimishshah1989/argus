#!/usr/bin/env bash
# reset.sh: puts the demo company back as it was on the morning of a demo. Runs nightly (systemd timer) and on demand:
#   sudo /opt/demo/reset.sh            (through SSM Session Manager, or the "Reset the demo" button of infra/DEMO.md)
# Only ever touches the demo database on this machine.
set -euo pipefail
cd /opt/demo
exec 9>/opt/demo/.reset.lock
flock -n 9 || { echo "demo reset: another reset is running" >&2; exit 1; }
set -a; . ./.env; set +a
param() { aws ssm get-parameter --region "$AWS_REGION" --with-decryption --name "/argus-demo/$1" --query Parameter.Value --output text; }
OWNER_PW="$(param owner-password)"; API_PW="$(param api-password)"; DEMO_PW="$(param demo-password)"
umask 077
printf 'POSTGRES_USER=demo_owner\nPOSTGRES_PASSWORD=%s\nPOSTGRES_DB=demo\n' "$OWNER_PW" > db.env
# The app logs in as app_api; the owner login migrates and builds the company. Never the same password.
{
  echo "APP_ENV=demo"
  echo "DATABASE_URL=postgres://app_api:${API_PW}@db:5432/demo"
  # Voice notes read by Sarvam, as on Cosmos. Optional: without the parameter the phone's own recogniser is used.
  SARVAM="$(param sarvam-api-key 2>/dev/null || true)"
  if [ -n "$SARVAM" ] && [ "$SARVAM" != "None" ]; then echo "SARVAM_API_KEY=${SARVAM}"; fi
} > app.env
{
  echo "MIGRATION_DATABASE_URL=postgres://demo_owner:${OWNER_PW}@db:5432/demo"
  echo "DATABASE_URL=postgres://app_api:${API_PW}@db:5432/demo"
  echo "APP_API_PASSWORD=${API_PW}"
  echo "DEMO_PASSWORD=${DEMO_PW}"
  echo "APP_ENV=demo"
} > migrate.env
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$REGISTRY" >/dev/null
docker compose up -d --wait db
# Rotating /argus-demo/owner-password needs `docker volume rm demo_pgdata` first: Postgres reads it only on first start.
docker compose stop server worker
# Whatever fails below, put the server and its worker back so the demo is not left offline.
trap 'docker compose up -d server worker >/dev/null 2>&1 || true' ERR
net="$(docker inspect -f '{{range $k, $_ := .NetworkSettings.Networks}}{{$k}}{{end}}' "$(docker compose ps -q db)")"
run() { docker run --rm --network "$net" --env-file migrate.env "$REGISTRY/uptimo-server:$IMAGE_TAG" node_modules/.bin/tsx "$@"; }
run scripts/migrate.ts
# demo:reset refuses a database holding any other company, so a wrong database changes nothing.
run tools/demo-company.ts reset --allow-remote
docker compose up -d
for _ in $(seq 1 30); do
  docker compose exec -T server wget -qO- http://localhost:3001/api/v1/health >/dev/null 2>&1 && { echo "demo reset: ok"; exit 0; }
  sleep 2
done
echo "demo reset: server did not become healthy" >&2; exit 1
