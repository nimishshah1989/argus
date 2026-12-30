# Handoff: Machines and PM polish, round 4

**Goal:** Polish only (Nimish, 29 Dec): fix what the round 4 review still found on the Machines and PM pages, nothing moved, renamed or removed.

**Done:**

- Empty company (like Resource on its first day): the register keeps Add machine inside its empty box and says what it lists; Energy, Age and Compare say what they show and what fills them, inside the same box (`screens/v2/state-hint.tsx`, `EMPTY_HINT` by model key; `ModelFrame` takes `action` and `drawer`).
- Cell moves: the empty card says how a move gets recorded (it repeated the headline).
- Planner lead: "1 person", "1 position" (plural keys).
- PM calendar: a done job's Action cell is empty (State already says Done).
- Factory map key: a register whose only kind has its name is named once.
- PM types form: "Minutes it takes" sized for digits on a computer.

**Checked:** vitest packages/shared + touched screens (663) and screens/v2 root + dashboard (522) pass; typecheck, eslint, prettier clean; pictures of the empty company before/after in /mnt/project-files/design-sweep/machines-pm/.

**Not done (kit, shared thread):** thousands separators in engine tables (Age "1026"), phone tables, date styles, header search on phone.

**Blocked:** none.
