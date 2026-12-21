# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix tables, menu and desktop layouts" · **Branch:** claude/project-thread-0c19og

## This PR: the floor on a desktop (ADR 0233) and the menu back as a foldable sidebar (ADR 0234), issue 1045

- Seed `plan/floor-wide-seed` (merged with `plan/foldable-sidebar-seed`): ADRs 0233 and 0234; floor.spec reads "In progress" inside the form; menu tests list all ten links on every width; fold button "Fold the men"; the action-center rail test checks a folded sidebar stays 60 px under the pointer; shell.tsx (no PageHead, open by default, link titles) and shell.css (top-menu block gone, no hover slide-out, open/folded from 761 px, grouped pages set in, Desk filled).
- Build: floor (`floor.css` top tabs, `Page.tsx` MineList beside the form when `useWide()`, `FloorPanel sync={false}`); `review.en.ts` fold labels; chat height `100dvh - 160px` now the title is back in the header.
- Local: gallery suite all pass (load-only timeouts pass alone); e2e menu specs pass except analytics "a head lands on Today" (fails locally on main too).
- Merged before: tables 1046, top menu 1047, Desk 1048, Chat 1049.

## Next

All layout parts done once this merges; check the sidebar and floor live on Cosmos and the demo.
