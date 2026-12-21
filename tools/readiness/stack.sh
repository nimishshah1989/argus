#!/usr/bin/env bash
# Readiness checks that need the running app (ADR 0240): builds the demo company in an empty database, starts the
# API and worker as production does, serves the web build through the production Caddyfile, then runs Schemathesis,
# k6, Lighthouse, the page crawl, the data checks, lychee and a signed-in ZAP scan. Never points at Cosmos or the live demo.
#
# Needs: OWNER_URL (superuser URL of an EMPTY Postgres 16 database), OUT (output folder), node 24 + pnpm install done,
# docker, k6, schemathesis, lychee and lighthouse on PATH. CHROMIUM_PATH optional.
set -euo pipefail
: "${OWNER_URL:?superuser URL of an empty database}" "${OUT:?output folder}"
mkdir -p "$OUT/lighthouse"
OUT=$(cd "$OUT" && pwd)
HOST=demo.localhost
BASE="http://$HOST:8080"
PW="readiness-$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
APP_URL=$(printf %s "$OWNER_URL" | sed -E 's#//[^@]*@#//app_api@#')
# app_api signs in with no password over the loopback (trust), as in the sandbox recipe; CI's service uses trust too.
export MIGRATION_DATABASE_URL="$OWNER_URL" APP_ENV=development DEFAULT_TENANT_SLUG=demo

pnpm migrate
psql "$OWNER_URL" -qc "ALTER ROLE app_api LOGIN"
DATABASE_URL="$APP_URL" DEMO_PASSWORD="$PW" pnpm demo:create
pnpm build:web

export DATABASE_URL="$APP_URL" NODE_ENV=production
# Throwaway push keys, so push routes are tested as configured instead of answering 503 "not configured".
eval "$(cd apps/server && node -e "const k=require('web-push').generateVAPIDKeys();console.log('export VAPID_PUBLIC_KEY='+k.publicKey+' VAPID_PRIVATE_KEY='+k.privateKey)")"
PORT=3000 ROLE=api nohup pnpm exec tsx apps/server/src/index.ts >"$OUT/server-api.log" 2>&1 &
PORT=3002 ROLE=worker nohup pnpm exec tsx apps/server/src/index.ts >"$OUT/server-worker.log" 2>&1 &
sed 's/server:3001/server:3000/' infra/Caddyfile >"$OUT/Caddyfile"
docker run -d --name readiness-caddy --network host --add-host server:127.0.0.1 \
  -e SITE_ADDRESS=:8080 -e ACME_EMAIL=nobody@example.com \
  -v "$OUT/Caddyfile:/etc/caddy/Caddyfile:ro" -v "$PWD/apps/web/dist:/srv/web:ro" caddy:2 >/dev/null
for _ in $(seq 60); do curl -sf -H "Host: $HOST" localhost:8080/api/v1/health >/dev/null && break; sleep 2; done

login() { curl -sf -H "Host: $HOST" -H 'content-type: application/json' localhost:8080/api/v1/auth/login \
  -d "{\"username\":\"$1\",\"password\":\"$PW\"}"; }
login "$(psql "$OWNER_URL" -Atc "SELECT username FROM login WHERE role = 'head' ORDER BY username LIMIT 1")" >"$OUT/login.json"
TOKEN=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$OUT/login.json','utf8')).token)")
USERS=$(psql "$OWNER_URL" -Atc "SELECT string_agg(username, ',') FROM (SELECT username FROM login WHERE NOT shared AND role IN ('admin', 'head', 'plant_head', 'supervisor') ORDER BY username LIMIT 10) u")

# 1. API: description from the route table, then fuzz paths and parameters (bodies are open objects).
DATABASE_URL="$APP_URL" pnpm exec tsx tools/readiness/openapi.ts "$OUT/openapi.json"
(cd "$OUT" && schemathesis run "$OUT/openapi.json" -u http://localhost:3000 -H "Authorization: Bearer $TOKEN" -H "Host: $HOST" \
  -c not_a_server_error -n 25 -w 2 --exclude-path-regex '/auth/(logout|password|sessions)' \
  --report junit --report-junit-path "$OUT/schemathesis.xml" --request-timeout 30 >"$OUT/schemathesis.log" 2>&1) || true

# 2. Load: 30 people for about 4 minutes, plus a burst of cold analytics reads.
k6 run -q -e BASE="http://127.0.0.1:8080" -e HOSTHDR="$HOST" -e PW="$PW" -e USERS="$USERS" \
  --summary-export "$OUT/k6.json" tools/readiness/load.js >"$OUT/k6.log" 2>&1 || true

# 3. Page crawl and Lighthouse, signed in.
TOKEN_FILE="$OUT/login.json" BASE="$BASE" pnpm exec tsx tools/readiness/crawl.ts "$OUT/crawl.json" >"$OUT/crawl.log" 2>&1 || true
OUT="$OUT" BASE="$BASE" TOKEN_FILE="$OUT/login.json" bash tools/readiness/lighthouse.sh || true

# 4. Data checks: structure, then every figure on every ticket.
integrity=$(psql "$OWNER_URL" -f tools/readiness/integrity.sql)
set +e
DATABASE_URL="$APP_URL" pnpm validate:full --tenant demo >"$OUT/validate-full.log" 2>&1
validate=$?
set -e
node -e "const r=JSON.parse(process.argv[1]);console.log(JSON.stringify({problems:r.rlsMissing+r.crossCompanyRows,latent:r.latent,validateExit:Number(process.argv[2])}))" \
  "$integrity" "$validate" >"$OUT/integrity.json"

# 5. Links inside the repository's own docs (outside sites block robots too often to score).
lychee --offline --no-progress --format json --output "$OUT/lychee-raw.json" --exclude-path node_modules \
  --exclude-path graphify-out './**/*.md' >/dev/null 2>&1 || true
node -e "const r=JSON.parse(require('fs').readFileSync('$OUT/lychee-raw.json','utf8'));console.log(JSON.stringify({errors:r.errors??0}))" \
  >"$OUT/lychee.json"

# 6. Signed-in attack scan (ADR 0245): ZAP's active API scan over every route, as the head who signed in above.
# localhost:8080 names no company, so the server falls back to DEFAULT_TENANT_SLUG=demo: the same company the token
# belongs to. Sign-out and password routes are left out so the scan keeps its session. Capped at 25 minutes.
node -e "const d=JSON.parse(require('fs').readFileSync('$OUT/openapi.json','utf8'));d.servers=[{url:'http://localhost:8080'}];
for(const p of Object.keys(d.paths))if(/\/auth\/(logout|password|sessions)/.test(p))delete d.paths[p];
require('fs').writeFileSync('$OUT/openapi-zap.json',JSON.stringify(d))"
chmod 777 "$OUT"
docker run --rm --network host -v "$OUT:/zap/wrk:rw" -e ZAP_AUTH_HEADER_VALUE="Bearer $TOKEN" zaproxy/zap-stable \
  zap-api-scan.py -t openapi-zap.json -f openapi -J zap-auth.json -r zap-auth.html -I \
  -z "-config scanner.maxScanDurationInMins=25" >"$OUT/zap-auth.log" 2>&1 || true

docker rm -f readiness-caddy >/dev/null
echo "readiness stack: outputs in $OUT"
