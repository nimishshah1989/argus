#!/usr/bin/env bash
# reset.sh: puts the demo company back as it was on the morning of a demo. Runs nightly (systemd timer) and on demand:
#   sudo /opt/demo/reset.sh            (through SSM Session Manager, or the "Reset the demo" button of infra/DEMO.md)
# The nightly run also stops and deletes prospects' trials that are past their last day (infra/DEMO.md, "Prospect trials"). Trials, by hand:
#   sudo /opt/demo/reset.sh trial new "Acme Forgings" [--days 3] [--slug acme]   prints the address and the logins
#   sudo /opt/demo/reset.sh trial extend <address> [--days N]  |  trial end <address>  |  trial list
#   sudo /opt/demo/reset.sh release    (what update.sh runs on every deploy) migrates and restarts on the new release but
#                                      KEEPS the demo company, its tickets and everyone's sign-ins; only the nightly reset rebuilds.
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
  if [ -n "$SARVAM" ] && [ "$SARVAM" != "None" ]; then
    echo "SARVAM_API_KEY=${SARVAM}"
    # Ask the manual's written answers (ADR 0166) go to Sarvam in India with the same key; passages show without it.
    printf 'AI_MANUALS_PROVIDER=sarvam\nAI_MANUALS_RESIDENCY_RECORD=ADR 0166\n'
  fi
  # Reports from the app (ADR 0285): filed as issues in this private repository. Optional: without both they wait in
  # the database, and the nightly rebuild carries them over.
  for p in github-reports-repo:GITHUB_REPORTS_REPO github-reports-token:GITHUB_REPORTS_TOKEN; do
    v="$(param "${p%%:*}" 2>/dev/null || true)"
    if [ -n "$v" ] && [ "$v" != "None" ]; then echo "${p##*:}=${v}"; fi
  done
  # AI (ADR 0380, infra/DEMO.md "AI"): the online model lookup needs the Anthropic key; reading plate photos goes to
  # Claude on Amazon Bedrock in Mumbai and needs the Bedrock key and both prices, else the server refuses to start, so
  # Bedrock is switched on only when all three are there. Optional: without them every AI feature stays off.
  v="$(param anthropic-api-key 2>/dev/null || true)"
  if [ -n "$v" ] && [ "$v" != "None" ]; then echo "ANTHROPIC_API_KEY=${v}"; fi
  bk="$(param bedrock-api-key 2>/dev/null || true)"
  pin="$(param ai-price-input 2>/dev/null || true)"; pout="$(param ai-price-output 2>/dev/null || true)"
  if [ -n "$bk" ] && [ "$bk" != "None" ] && [[ "$pin" =~ ^[0-9.]+$ ]] && [[ "$pout" =~ ^[0-9.]+$ ]]; then
    printf 'AI_PROVIDER=bedrock\nAI_BEDROCK_REGION=ap-south-1\nAWS_BEARER_TOKEN_BEDROCK=%s\n' "$bk"
    printf 'AI_PRICE_INPUT_USD_PER_MTOK=%s\nAI_PRICE_OUTPUT_USD_PER_MTOK=%s\n' "$pin" "$pout"
  fi
  # The online lookup (ADR 0383) signs its calls with its own access key: the org's region rule denies Bedrock keys in
  # the US. Its keys are copied, but AI_LOOKUP is not written: the lookup stays hidden until it can prove its values
  # (ADR 0384 item 7). Adding AI_LOOKUP=on here turns it back on.
  lk="$(param lookup-access-key-id 2>/dev/null || true)"; ls="$(param lookup-secret-access-key 2>/dev/null || true)"
  if [ -n "$lk" ] && [ "$lk" != "None" ] && [ -n "$ls" ] && [ "$ls" != "None" ]; then
    printf 'AWS_LOOKUP_ACCESS_KEY_ID=%s\nAWS_LOOKUP_SECRET_ACCESS_KEY=%s\n' "$lk" "$ls"
  fi
  unset v bk pin pout lk ls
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
# The database image moved from Alpine (musl) to Debian (glibc) for pgvector on 1 Jan 2027: text sorts differently, so
# any database whose recorded collation version no longer matches rebuilds its indexes once and records the new one.
# Alpine records no version at all (NULL), and REFRESH COLLATION VERSION refuses NULL -> 2.41 ("invalid collation
# version change"; failed the 46e3cbf release on the stand-in demo), so the version is written directly instead.
for d in $(docker compose exec -T db psql -U demo_owner -d demo -Atc \
  "SELECT datname FROM pg_database WHERE datallowconn AND datcollversion IS DISTINCT FROM pg_database_collation_actual_version(oid)"); do
  docker compose exec -T db psql -v ON_ERROR_STOP=1 -U demo_owner -d "$d" -qc "REINDEX DATABASE \"$d\"" \
    -c "UPDATE pg_database SET datcollversion = pg_database_collation_actual_version(oid) WHERE datname = current_database()"
done
# Rotating /argus-demo/owner-password needs `docker volume rm demo_pgdata` first: Postgres reads it only on first start.
net="$(docker inspect -f '{{range $k, $_ := .NetworkSettings.Networks}}{{$k}}{{end}}' "$(docker compose ps -q db)")"
run() { docker run --rm --network "$net" --env-file migrate.env "$REGISTRY/uptimo-server:$IMAGE_TAG" node_modules/.bin/tsx "$@"; }

# Caddy serves (and gets a certificate for) the demo's own names plus, for each trial whose logins work, the same names
# with the trial's label in front: acme.demo.uptimo.parallaxindia.com. A wildcard DNS record (infra/demo/main.tf)
# points every such name here. Sets SITE_ADDRESS in .env; the next `docker compose up` gives it to Caddy.
addresses() {
  grep -q '^BASE_SITE_ADDRESS=' .env || printf 'BASE_SITE_ADDRESS="%s"\n' "$SITE_ADDRESS" >> .env
  base="${BASE_SITE_ADDRESS:-$SITE_ADDRESS}"
  list="$base"
  for slug in $(run tools/demo-trial.ts live-addresses --allow-remote); do
    case "$slug" in *[!a-z0-9-]*) continue ;; esac
    IFS=',' read -ra names <<< "$base"
    for name in "${names[@]}"; do list="$list, $slug.${name// /}"; done
  done
  sed -i "s|^SITE_ADDRESS=.*|SITE_ADDRESS=\"$list\"|" .env
  # Compose prefers the shell's value to .env's, and this script exported the old one when it read .env.
  export SITE_ADDRESS="$list"
}

if [ "${1:-}" = trial ]; then
  shift
  case "${1:-}" in new | extend | end | list) ;; *) echo "usage: reset.sh trial new|extend|end|list ..." >&2; exit 2 ;; esac
  out="$(run tools/demo-trial.ts "$@" --allow-remote)"
  echo "$out"
  [ "$1" = list ] && exit 0
  addresses
  docker compose up -d caddy >/dev/null
  slug="$(sed -n 's/^trial: //p' <<< "$out")"
  if [ -n "$slug" ]; then
    IFS=',' read -ra names <<< "${BASE_SITE_ADDRESS:-$SITE_ADDRESS}"
    echo "address: https://$slug.${names[0]// /}  (the first sign-in may take a minute while its certificate is issued)"
  fi
  exit 0
fi

healthy() {
  for _ in $(seq 1 30); do
    docker compose exec -T server wget -qO- http://localhost:3001/api/v1/health >/dev/null 2>&1 && { echo "demo $1: ok"; exit 0; }
    sleep 2
  done
  echo "demo $1: server did not become healthy" >&2; exit 1
}

docker compose stop server worker
# Whatever fails below, put the server and its worker back so the demo is not left offline.
trap 'docker compose up -d server worker >/dev/null 2>&1 || true' ERR
run scripts/migrate.ts

# A release must not rebuild the company: that deletes every sign-in and gives every ticket a new id, so whoever is
# using the demo (a presenter mid-demo, a prospect on a trial) is signed out and their open pages break (22 Dec 2026).
if [ "${1:-}" = release ]; then
  addresses || echo "demo release: trial addresses not refreshed" >&2
  docker compose up -d
  healthy release
fi

# demo:reset refuses a database holding any other company, so a wrong database changes nothing.
run tools/demo-company.ts reset --allow-remote
# Trials past their last day: logins stop the night after it, the company is deleted the night after that.
run tools/demo-trial.ts sweep --allow-remote || echo "demo reset: the trial sweep failed" >&2
addresses || echo "demo reset: trial addresses not refreshed" >&2
docker compose up -d
healthy reset
