#!/usr/bin/env bash
# deploy.sh deploy <tag> | rollback. Runs on the instance; CI ships it over SSM on every deploy.
set -euo pipefail
UPTIMO_DIR="${UPTIMO_DIR:-/opt/uptimo}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-60}"
DB_INSTANCE_ID="${DB_INSTANCE_ID:-uptimo-postgres}"
SNAPSHOT_WAIT="${SNAPSHOT_WAIT:-1200}" # seconds to wait for the snapshot before giving up
cd "$UPTIMO_DIR"
set -a; . ./.env; set +a
# The manual reader (ADR 0166) has its own image tag, services/reader's tree hash, which deploy.yml ships as
# instance/reader.tag. Without one the reader is simply not started (compose profile "reader").
READER_TAG="$(cat "$UPTIMO_DIR/instance/reader.tag" 2>/dev/null || true)"
case "$READER_TAG" in
  '' | *[!A-Za-z0-9._-]*) READER_TAG=none READER_URL='' ;;
  *) READER_URL=http://reader:8090 && export READER_TAG COMPOSE_PROFILES=reader ;;
esac
# Without a reader the server and worker get no READER_URL, so they never call one that is not running.
export READER_URL
# The reader checks the same token the server sends; it gets that one line of app.env, never the rest of it.
# (app.env is written by refresh-env.sh; before its first run there is none, and no token.)
READER_TOKEN="$( (sed -n 's/^READER_TOKEN=//p' app.env 2>/dev/null || true) | head -n1)"
export READER_TOKEN

current="$(cat .current_tag 2>/dev/null || true)"
previous="$(cat .previous_tag 2>/dev/null || true)"

up() { IMAGE_TAG="$1" docker compose up -d; }

healthy() {
  local tries=$((HEALTH_TIMEOUT / 2))
  [ "$tries" -ge 1 ] || tries=1
  for ((i = 1; i <= tries; i++)); do
    docker compose exec -T server wget -qO- http://localhost:3001/api/v1/health >/dev/null 2>&1 && return 0
    [ "$i" -lt "$tries" ] && sleep 2
  done
  return 1
}

# One real PDF made inside the running container (scripts/pdf-smoke.ts): no Chromium, no Gujarati font or a user
# that cannot run Chromium fails the release here, not on the first report somebody prints.
pdf_works() {
  local out
  if out="$(docker compose exec -T server node_modules/.bin/tsx scripts/pdf-smoke.ts 2>&1)"; then return 0; fi
  echo "PDF check failed: $(printf '%s' "$out" | tail -3)"
  return 1
}

# Before migrations that change the database: a snapshot you can restore (CLAUDE.md: back up first).
# Sets `snapshot` to its name, or leaves it empty when nothing was pending. Any answer that is not exactly
# "pending: 0" counts as pending, so a doubt is settled by taking the snapshot.
snapshot=""
snapshot_if_migrating() {
  local image="$1" tag="$2" out short
  if ! out="$(docker run --rm --env-file "$UPTIMO_DIR/migrate.env" "$image" \
    node_modules/.bin/tsx scripts/migrate.ts --pending)"; then
    echo "could not read the database's migration state; nothing changed; ${current:-nothing} still running"
    exit 1
  fi
  if printf '%s\n' "$out" | grep -qx 'pending: 0'; then return 0; fi
  short="${tag//[^A-Za-z0-9]/}"
  snapshot="uptimo-pre-${short:0:12}-$(date -u +%Y%m%d%H%M%S)"
  echo "migrations are pending; taking snapshot $snapshot of $DB_INSTANCE_ID first"
  if ! { aws rds create-db-snapshot --region "$AWS_REGION" --db-instance-identifier "$DB_INSTANCE_ID" \
      --db-snapshot-identifier "$snapshot" >/dev/null &&
    timeout "$SNAPSHOT_WAIT" aws rds wait db-snapshot-available --region "$AWS_REGION" \
      --db-snapshot-identifier "$snapshot"; }; then
    echo "snapshot $snapshot failed or timed out; nothing migrated; ${current:-nothing} still running"
    exit 1
  fi
}

# The disk holds a few large images (Chromium is in the server image). Before pulling a new release, drop every
# uptimo image except the running one and the rollback one, then dangling layers; nothing else is touched.
free_space() {
  local keep="$1"
  docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '/uptimo-(server|web|reader):' |
    grep -vE ":(${keep}|${READER_TAG})$" | xargs -r docker image rm >/dev/null 2>&1 || true
  docker image prune -f >/dev/null 2>&1 || true
}

prepare() {
  "$UPTIMO_DIR/instance/refresh-env.sh"
  # refresh-env.sh may have rewritten SITE_ADDRESS, and compose prefers the shell's value to .env's: read it again.
  set -a; . ./.env; set +a
  aws ecr get-login-password --region "$AWS_REGION" |
    docker login --username AWS --password-stdin "$ECR_REGISTRY"
}

deploy() {
  local tag="$1" image
  image="$ECR_REGISTRY/uptimo-server:$tag"
  prepare
  free_space "$(printf '%s|%s|%s' "${current:-none}" "${previous:-none}" "$tag")"
  IMAGE_TAG="$tag" docker compose pull
  snapshot_if_migrating "$image" "$tag"
  if ! docker run --rm --env-file "$UPTIMO_DIR/migrate.env" "$image" \
    node_modules/.bin/tsx scripts/migrate.ts; then
    echo "migration failed; ${current:-nothing} still running${snapshot:+; snapshot $snapshot was taken first}"
    exit 1
  fi
  up "$tag" || true
  if healthy && pdf_works; then
    if [ -n "$current" ] && [ "$current" != "$tag" ]; then echo "$current" > .previous_tag; fi
    echo "$tag" > .current_tag
    echo "deployed $tag"
    return
  fi
  if [ -z "$current" ]; then
    echo "release check failed on the first deploy; nothing to roll back to"
    exit 1
  fi
  up "$current"
  echo "release check failed; rolled back to $current"
  if [ -n "$snapshot" ]; then
    echo "WARNING: the database was already migrated for $tag, so $current is running on the NEW schema."
    echo "That is safe only if the migration was additive (nothing dropped or renamed)."
    echo "Check the app now. To undo the data change, restore snapshot $snapshot (infra/RESTORE.md)."
  fi
  healthy || echo "WARNING: $current is not healthy either"
  exit 1
}

rollback() {
  prepare
  if [ -z "$previous" ]; then echo "no previous release"; exit 1; fi
  up "$previous"
  healthy || { echo "health failed after rollback to $previous"; exit 1; }
  echo "$previous" > .current_tag
  echo "$current" > .previous_tag
  echo "rolled back to $previous"
}

# A company added or removed (infra/COMPANIES.md): Caddy restarts on the running release with the new address list
# and gets each new address its certificate. The API and worker keep running; only Caddy restarts (a few seconds).
addresses() {
  prepare
  if [ -z "$current" ]; then echo "nothing is running yet; deploy first"; exit 1; fi
  IMAGE_TAG="$current" docker compose up -d caddy
  healthy || { echo "WARNING: health failed after the address change"; exit 1; }
  echo "caddy answers for: $SITE_ADDRESS"
}

case "${1:-}" in
  deploy) deploy "${2:?usage: deploy.sh deploy <tag> | rollback | addresses}" ;;
  rollback) rollback ;;
  addresses) addresses ;;
  *) echo "usage: deploy.sh deploy <tag> | rollback | addresses"; exit 1 ;;
esac
