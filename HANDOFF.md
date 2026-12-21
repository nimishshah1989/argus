# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: main's flaky gallery test (breakdown pages' rows drawer)

- `analytics-breakdown-pages.spec.ts:237` failed 6 of 9 main runs from 4f235e1: the drawer still said "Loading…" at the 5 s default.
- Not stuck, slow: on a cold dev server it failed 4 of 6 locally; with a 30 s wait all passed. Click to rows measured 4.7 s on the
  warm dev server: the page under the drawer is the old page drawn open plus All the numbers opened whole (review batch 8),
  and opening the drawer redraws the page and re-measures every chart (drawer.tsx dispatches resize).
- Memoising the explorer's printed parts did not move it (4.7 s before and after), so no product change here.
- Seed `plan/gallery-drawer-wait-seed`: that one wait gets 15 s (as v2-action-center.spec does). Cold dev server: 8 of 8 pass.
- PR body lists `Screens: S07-bd-pm, S09-mttr-mtbf` (the pages the test opens); loop-guard rejects `Screens: none` when HANDOFF.md changes.

## Unverified / next

- The production build's click-to-rows time on this page was not measured; if Nimish wants it under a second, look at the
  drawer's resize-on-open (kit, protected) and the context values EntityShell rebuilds every render.
