#!/usr/bin/env bash
# Readiness checks that need the running app (ADR 0240): builds the demo company in an empty database, starts the
# API and worker as production does, serves the web build through the production Caddyfile, then runs Schemathesis,
# k6, Lighthouse, the page crawl, the link check, the data checks, lychee and a signed-in ZAP scan. Never points at Cosmos or the live demo.
#
# Needs: OWNER_URL (superuser URL of an EMPTY Postgres 16 database), OUT (output folder), node 24 + pnpm install done,
# docker, k6, schemathesis, lychee and lighthouse on PATH. CHROMIUM_PATH optional.
set -euo pipefail
: "${OWNER_URL:?superuser URL of an empty database}" "${OUT:?output folder}"
mkdir -p "$OUT/lighthouse"
OUT=$(cd "$OUT" && pwd)
REPO=$(pwd)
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

# 1. The API description from the routes' own validators (ADR 0255). The fuzz itself runs after the data checks (4b),
# so the rows it writes cannot touch the load, page and data results.
pnpm openapi "$OUT/openapi.json"

# 2. Load: 30 people for about 4 minutes, plus a burst of cold analytics reads.
k6 run -q -e BASE="http://127.0.0.1:8080" -e HOSTHDR="$HOST" -e PW="$PW" -e USERS="$USERS" \
  --summary-export "$OUT/k6.json" tools/readiness/load.js >"$OUT/k6.log" 2>&1 || true

# 3. Page crawl and Lighthouse, signed in.
TOKEN_FILE="$OUT/login.json" BASE="$BASE" pnpm exec tsx tools/readiness/crawl.ts "$OUT/crawl.json" >"$OUT/crawl.log" 2>&1 || true
OUT="$OUT" BASE="$BASE" TOKEN_FILE="$OUT/login.json" bash tools/readiness/lighthouse.sh || true

# 3b. Link check (apps/web/e2e/links, 30 Dec 2026): as each role on a laptop, every button, link, tab and row is
# pressed and where it lands is written down, then Back from every page a press opened. Presses never write: any change
# a press asks for is answered inside the browser. Its own API with the e2e rate limits (one person pressing hundreds of
# things a minute), behind the web build's own preview server, whose proxy sends the API the default company's host.
# Each role has a time limit; pages found but not opened are counted in the report, never dropped silently.
PORT=3001 ROLE=api NODE_ENV=test E2E_RATE_LIMIT_MAX=1000000 nohup pnpm exec tsx apps/server/src/index.ts \
  >"$OUT/server-links.log" 2>&1 &
LINKS_API=$!
(cd apps/web && nohup pnpm exec vite preview --host 127.0.0.1 --port 3005 --strictPort >"$OUT/preview-links.log" 2>&1 &)
for _ in $(seq 60); do curl -sf 127.0.0.1:3005/api/v1/health >/dev/null && break; sleep 2; done
mkdir -p "$OUT/links"
# The pages are taken in an order set by the date, so a time-boxed night reaches different pages each night. Other
# roles press only what admin did not (--pressed): the same control on the same page goes to the same place.
for pair in admin:12:1440 head:5:1440 supervisor:4:1440 technician:3:390 operator:3:390; do
  role=${pair%%:*}
  rest=${pair#*:}
  user=$(psql "$OWNER_URL" -Atc "SELECT username FROM login WHERE role = '$role' AND NOT shared ORDER BY username LIMIT 1")
  [ -n "$user" ] || continue
  pnpm exec tsx apps/web/e2e/links/crawl.ts --base http://127.0.0.1:3005 --user "$user" --password "$PW" \
    --width "${rest#*:}" --workers 2 --minutes "${rest%%:*}" --samples 1 --shuffle "$(date -u +%F)" \
    --out "$OUT/links/$role" --known "$OUT/links/admin" --pressed "$OUT/links/admin" \
    --start /settings --start /analytics/guide >"$OUT/links/$role.log" 2>&1 || true
done
pnpm exec tsx apps/web/e2e/links/report.ts --openapi "$OUT/openapi.json" --out "$OUT" "$OUT"/links/*/ \
  >"$OUT/links.log" 2>&1 || true
kill "$LINKS_API" 2>/dev/null || true
pkill -f "vite preview --host 127.0.0.1 --port 3005" 2>/dev/null || true

# 4. Data checks: structure, then every figure on every ticket.
integrity=$(psql "$OWNER_URL" -f tools/readiness/integrity.sql)
set +e
DATABASE_URL="$APP_URL" pnpm validate:full --tenant demo >"$OUT/validate-full.log" 2>&1
validate=$?
set -e
node -e "const r=JSON.parse(process.argv[1]);console.log(JSON.stringify({problems:r.rlsMissing+r.crossCompanyRows,latent:r.latent,validateExit:Number(process.argv[2])}))" \
  "$integrity" "$validate" >"$OUT/integrity.json"

# 4b. API fuzz, the recipe of docs/TESTING.md section 11: a seeded plant, real ids in the config, and an API of its own
# with the e2e rate limits so one fuzzer from one address is not throttled. Pass mark: no failing operation and at
# least 80% of operations answering 2xx at least once (fuzz-share.ts).
PORT=3001 ROLE=api NODE_ENV=test E2E_RATE_LIMIT_MAX=1000000 PUBLIC_BASE_DOMAIN=localhost \
  nohup pnpm exec tsx apps/server/src/index.ts >"$OUT/server-fuzz.log" 2>&1 &
FUZZ_API=$!
for _ in $(seq 60); do curl -sf -H "Host: $HOST" localhost:3001/api/v1/health >/dev/null && break; sleep 2; done
ADMIN=$(psql "$OWNER_URL" -Atc "SELECT username FROM login WHERE role = 'admin' AND NOT shared ORDER BY username LIMIT 1")
pnpm fuzz:seed http://localhost:3001 "$HOST" "$ADMIN" "$PW" >"$OUT/fuzz-seed.log" 2>&1 || true
MIGRATION_DATABASE_URL="$OWNER_URL" pnpm fuzz:config "$OUT/fuzz.toml" demo "$ADMIN" >"$OUT/fuzz-config.log" 2>&1
FUZZ_TOKEN=$(curl -sf -H "Host: $HOST" -H 'content-type: application/json' localhost:3001/api/v1/auth/login \
  -d "{\"username\":\"$ADMIN\",\"password\":\"$PW\"}" | node -e "process.stdin.on('data',d=>console.log(JSON.parse(d).token))")
(cd "$OUT" && SCHEMATHESIS_HOOKS="$REPO/tools/fuzz-hooks.py" schemathesis --config-file "$OUT/fuzz.toml" run "$OUT/openapi.json" \
  --url http://localhost:3001 -H "Authorization: Bearer $FUZZ_TOKEN" -H "Host: $HOST" --continue-on-failure \
  --exclude-checks positive_data_acceptance,negative_data_rejection,unsupported_method \
  --exclude-path-regex '/auth/(logout|password|sessions)|/people/[^/]+/sign-out|/conversation/stream' \
  --report junit,har --report-junit-path "$OUT/schemathesis.xml" --report-har-path "$OUT/fuzz.har" \
  --request-timeout 30 >"$OUT/schemathesis.log" 2>&1) || true
kill "$FUZZ_API" 2>/dev/null || true
pnpm exec tsx tools/readiness/fuzz-share.ts "$OUT/openapi.json" "$OUT/fuzz.har" >"$OUT/fuzz-share.json" || true
rm -f "$OUT/fuzz.har" # every request and reply: large, and it holds the session token

# 5. Links inside the repository's own docs (outside sites block robots too often to score).
lychee --offline --no-progress --format json --output "$OUT/lychee-raw.json" --exclude-path node_modules \
  --exclude-path graphify-out './**/*.md' >/dev/null 2>&1 || true
node -e "const r=JSON.parse(require('fs').readFileSync('$OUT/lychee-raw.json','utf8'));console.log(JSON.stringify({errors:r.errors??0}))" \
  >"$OUT/lychee.json"

# 6. Signed-in attack scan (ADR 0245): ZAP's active API scan over every route, as the head who signed in above.
# It gets an API of its own with the e2e rate limits, like the fuzzer: through Caddy on :3000 nearly every request
# (47k on 22 Dec) answered 429, so ZAP compared rate-limit replies. 127.0.0.1 names no company, so the server falls
# back to DEFAULT_TENANT_SLUG=demo: the same company the token belongs to. Sign-out and password routes are left out
# so the scan keeps its session. Capped at 25 minutes. Its log gives zap-status.json (what each path answered).
node -e "const d=JSON.parse(require('fs').readFileSync('$OUT/openapi.json','utf8'));d.servers=[{url:'http://127.0.0.1:3003'}];
for(const p of Object.keys(d.paths))if(/\/auth\/(logout|password|sessions)/.test(p))delete d.paths[p];
require('fs').writeFileSync('$OUT/openapi-zap.json',JSON.stringify(d))"
PORT=3003 ROLE=api NODE_ENV=test E2E_RATE_LIMIT_MAX=1000000 PUBLIC_BASE_DOMAIN=localhost \
  nohup pnpm exec tsx apps/server/src/index.ts >"$OUT/server-zap.log" 2>&1 &
ZAP_API=$!
for _ in $(seq 60); do curl -sf 127.0.0.1:3003/api/v1/health >/dev/null && break; sleep 2; done
chmod 777 "$OUT"
docker run --rm --network host -v "$OUT:/zap/wrk:rw" -e ZAP_AUTH_HEADER_VALUE="Bearer $TOKEN" zaproxy/zap-stable \
  zap-api-scan.py -t openapi-zap.json -f openapi -J zap-auth.json -r zap-auth.html -I \
  -z "-config scanner.maxScanDurationInMins=25" >"$OUT/zap-auth.log" 2>&1 || true
kill "$ZAP_API" 2>/dev/null || true
pnpm exec tsx tools/readiness/zap-status.ts "$OUT/server-zap.log" >"$OUT/zap-status.json" || true

docker rm -f readiness-caddy >/dev/null
echo "readiness stack: outputs in $OUT"
