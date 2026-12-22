# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: Bhaven's 22 Dec replies (rows 35, 36, 38, 53, 88)

- Seed `plan/review-22dec-seed`: ADR 0226 (Live board four states + crew; row 35 tooltip), chart kit
  `option-bars.ts` (enterable tooltip, detail lines in columns that scroll), test changes for the Live board
  (board.spec day tiles now on the TV; gallery pinned order/rows; view.test), timeline tooltip, Add machine.
- Row 53: ticket head boxes the problem with a "Problem description" label (`breakdown-review` catalogue key).
- Row 38: factory map cells read "N machines", plus each register's count when a cell mixes them.
- Row 35: every machine of a year in the timeline tooltip (cap of 12 removed).
- Row 88: browser Live board = summary strip (Nobody started / In progress / Paused / Waiting; Waiting = wait reason
  marked vendor or pausing SLA), every machine with who is on it (lead + `/state/crew`), stop columns. Ages and day
  tiles stay on the TV; Park for later links there.
- Row 36: Add machine = kind picker (plant's segments) then the old form for CNC/robot, conventional/process/utility,
  or DG; category from that register's machines (+ new category box), location and cell from Settings lists.
- Tested: typecheck, eslint, prettier, ui:check, vitest 4,577 pass; gallery board/machines/desk/shell specs 76 pass;
  local click-through (Live board, ticket, factory map, Add machine saved two machines).
- Unverified: e2e board.spec (needs Docker; CI runs it); the tooltip's scroll on a real pointer.

## Next

- Row 44 (PM planning on the machine page) waits on Bhaven's PM planner file.
- Refresh `/mnt/project-files/bhaven-review/bhaven-review-status.xlsx` after this is live.
