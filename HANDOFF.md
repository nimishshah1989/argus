# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix tables, menu and desktop layouts" · **Branch:** claude/project-thread-0c19og

## This PR: a narrower side menu (ADR 0234), issue 1045

- Nimish 21 Dec 13:38Z: the open sidebar was wider than needed; make it the longest name plus a small margin.
- Seed `plan/sidebar-width-seed`: `--size-v2-rail-open` 212 px -> 168 px (tokens.css), shell.css comments, ADR 0234 point 1.
- Measured on a local build at 1440 px: the longest rail link is "Park for later" (set in 24 px) at 146 px, the Gujarati longest the same; 146 + 16 rail padding + 6 margin = 168. Other roles' links (Floor, Live board) are shorter. The drawer and phone menu use the same token.
- Local: vitest ui 470 pass; gallery v2-shell, action-center rail, entity links, board-settings, desk-order 38 pass.
- Merged before: tables 1046, top menu 1047, Desk 1048, Chat 1049, sidebar + Floor 1051.

## Next

Check the narrower sidebar live on Cosmos and the demo. A new rail name longer than "Park for later" would need this token raised.
