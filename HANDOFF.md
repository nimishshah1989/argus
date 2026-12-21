# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Make every page load under a second" · **Branch:** plan/prefetch-after-load

## This PR: lighter page start on phones

- `App.tsx`: the other pages are prefetched 8 s after the load event, not at it. On a local production build at
  phone throttling, Floor scored about 70 with the prefetch at load and 84-91 with the delay (alternating builds).
- `app-update.ts`: `inChangeover` returns early with no shifts, so it builds no date formatter on every render.
- Machine page: the AMC/legal records block asks `/settings/registers` only for a login holding
  `settings.lists`; the rest got a 403 on every open (load test finding 5).
- Test: `apps/web/src/app-update-no-shifts.test.ts`.

## Next

- Speed thread: cold figures reads queue one at a time in the worker (load test finding 3); figures reply is
  ~6.6 MB raw on first open (finding 4). Phone Lighthouse for Today and Breakdowns is still under 80.
