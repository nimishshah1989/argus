# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** claude/project-thread-p8zmn9

## This PR: a smaller first download (speed, part 2)

- `apps/web/src/App.tsx`: every page except sign-in, floor, desk, desk settings and plant settings (offline-tested flows, e2e uses the dev server) is `React.lazy`. Main script 383 KB -> 168 KB gzip. Production fetches the other chunks after window load; the service worker precaches them too.
- `packages/domain/package.json` `"sideEffects": false` (no module in it runs code on import): the analytics engine leaves the `data` chunk every page loads (300 KB / 97 KB gzip -> 52 KB / 16 KB).
- `apps/web/src/main.tsx`: queries under `['analytics-figures']` refetch every 5 min, not 30 s. Open screens already poll the 5 s version HEAD (figures-version.ts) and refetch on a move.

## Done before (same thread)

- PR 1040 merged: figures reply text kept per kept run + ETag/304 (local bench 358 -> 62 ms per read).

## Next

- Cosmos per-route p99 from CloudWatch (needs Nimish's `aws sso login`), then whatever it shows. Not done: Gujarati catalogue (~29 KB gzip) still loads for everyone though Gujarati is off; `/config` is read 2-3 times per page.
