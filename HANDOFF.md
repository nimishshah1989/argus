# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix tables, menu and desktop layouts" · **Branch:** claude/project-thread-0c19og

## This PR: the floor on a desktop (issue 1045, part 5 of 5; ADR 0233)

- Seed `plan/floor-wide-seed`: ADR 0233; floor.spec reads "In progress" inside the report form (the list beside it shows it too on a desktop).
- Build: `floor.css` from 1024 px: tabs a sticky top row, account button fixed at its right end, page up to 1280 px, `.v2-floor-side` grid. `Page.tsx` renders `MineList side` beside the report flow when `useWide()`; `FloorPanel` gains `sync={false}` so the page shows one sync status.
- Phone unchanged. Local e2e: floor, floor-voice, floor-chat, who-is-acting, trial-journey, chat (chromium, phone, gujarati) pass; gallery floor-order/floor-native pass.
- Merged before: tables 1046, top menu 1047, Desk 1048, Chat 1049 (2ff3150).

## Next

All five layout parts done once this merges. Check each live on Cosmos and the demo. Open: gallery analytics-breakdown-pages drawer test failed once on main (f3e98b9) and once on PR 1048, passed on re-run and locally; watch it.
