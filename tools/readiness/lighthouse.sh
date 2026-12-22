#!/usr/bin/env bash
# Lighthouse on the signed-in app, phone and desktop presets (ADR 0240). One Chromium with a remote-debugging port
# holds the sign-in in localStorage; Lighthouse attaches to it with --disable-storage-reset so the pages open signed in.
# Needs: OUT, BASE (http://<tenant>.localhost:8080), TOKEN_FILE, `lighthouse` on PATH. CHROMIUM_PATH optional.
set -euo pipefail
: "${OUT:?}" "${BASE:?}" "${TOKEN_FILE:?}"
mkdir -p "$OUT/lighthouse"
host=$(node -e "console.log(new URL('$BASE').hostname)")
chrome=${CHROMIUM_PATH:-$(command -v google-chrome || command -v chromium)}
profile=$(mktemp -d)
"$chrome" --headless=new --no-sandbox --remote-debugging-port=9222 --user-data-dir="$profile" \
  --host-resolver-rules="MAP $host 127.0.0.1" about:blank >/dev/null 2>&1 &
chrome_pid=$!
trap 'kill $chrome_pid 2>/dev/null || true; rm -rf "$profile"' EXIT
for _ in $(seq 60); do curl -sf http://127.0.0.1:9222/json/version >/dev/null && break; sleep 1; done # Chromium can take more than a few seconds on a busy runner
node --input-type=module -e "
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const login = JSON.parse(readFileSync(process.env.TOKEN_FILE, 'utf8'));
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = await browser.contexts()[0].newPage();
await page.goto(process.env.BASE + '/login');
await page.evaluate(([t, u]) => {
  localStorage.setItem('uptimo_token', t);
  localStorage.setItem('uptimo_who', JSON.stringify({ loginId: u.id, actingPersonId: u.actingPersonId, name: u.name }));
}, [login.token, login.user]);
await page.close();
await browser.close();
"
pages=(/floor /analytics/today /analytics/machines /analytics/breakdowns /analytics/pm /analytics/reports /desk /spares /chat)
# Phone pages run 3 times and score.ts takes the median, as Lighthouse advises for run-to-run variance: a throttled
# phone run on a shared runner moved Floor from 90+ to 87 with byte-identical scripts (22 Dec). Desktop runs once.
for preset in mobile desktop; do
  runs=1
  [ "$preset" = mobile ] && runs=3
  for path in "${pages[@]}"; do
    name="${preset}$(echo "$path" | tr '/' '_')"
    extra=()
    [ "$preset" = desktop ] && extra=(--preset=desktop)
    for run in $(seq "$runs"); do
      file="$name.json"
      [ "$runs" -gt 1 ] && file="$name.run$run.json"
      lighthouse "$BASE$path" --port=9222 --disable-storage-reset --only-categories=performance,accessibility,best-practices \
        "${extra[@]}" --output=json --output-path="$OUT/lighthouse/$file" --quiet --max-wait-for-load=30000 ||
        echo "lighthouse failed: $path ($preset, run $run)"
    done
  done
done
