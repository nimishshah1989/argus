# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix tables, menu and desktop layouts" · **Branch:** claude/project-thread-0c19og

## This PR: fixed top menu (issue 1045, part 2 of 5; ADR 0230)

- Seed `plan/top-menu-seed`: shell.tsx (grouped items via `NavItem.under`, `PageHead` drawn from attributes), shell.css (from 1024 px the rail is the header row's left part; `.v2-main` is `display: contents`; drop-downs on hover/focus; drawer from x 0; search an icon below 1440), ADR 0230, RESERVED row Layout (ADRs 0230-0234), and the tests that read the menu (unit, e2e, gallery order lists).
- Build: `screens/v2/nav.ts` `topMenu` orders Today, Breakdowns, Machines (+Spares), PM, Team, Reports (+Park), Chat, Desk.
- Below 1024 px nothing changes (slim rail, phone menu button); grouped items are listed after their parent there.
- Part 1 (tables, PR 1046) merged: ef63e59.

## Next

3. Desk full width on desktop (queues side by side). 4. Chat two-pane. 5. Floor top tabs + side-by-side. Phone views unchanged. Mockups: /mnt/project-files/layout-proposal/.
