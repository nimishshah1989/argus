# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix tables, menu and desktop layouts" · **Branch:** claude/project-thread-0c19og

## This PR: Chat fills the screen on a desktop (issue 1045, part 4 of 5; ADR 0232)

- Seed `plan/chat-wide-seed`: ADR 0232 only.
- Build: `screens/v2/chat/chat.css`: from 1024 px the grid is the screen height under the menu (`100dvh - 210px`), list and messages scroll in their panes, the third column (a room's people) only when it has content (`:has`); the one-pane switch moved from 1100 px to 1023 px.
- CSS only; markup and phone view unchanged. Checked on a local demo build at 1440 px.
- Merged before: tables 1046, top menu 1047, Desk 1048 (d29ce07).

## Next

5. Floor on a desktop: tabs as a top row, report form beside My complaints (built in a local copy, ADR 0233 drafted). Phone views unchanged. Mockups: /mnt/project-files/layout-proposal/.
