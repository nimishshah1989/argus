# Handoff: machine capacity by size (Nimish's parts 1 and 2)

## Done

- Specs per machine model (`machine_model`, migration 0125, ADR 0280): matched to machines by the model text with
  spaces, dashes and dots ignored, plus other spellings. Every value confirmed by a person; missing stays missing.
- Sheet reading on our server without AI (`packages/domain/src/capacity/sheet.ts`): model-per-column PDF tables.
  Checked by hand on one real maker catalogue (not committed): 11 values read correctly. Scans and photos: typed in.
- `/analytics/capacity` (Machines menu, "Capacity by size"): figures, open breakdowns and their backups, sizes with
  hours lost to breakdowns and PM, a part-size finder, the specs each model still needs.
  `/analytics/capacity/models/:key`: read a sheet, tick values, type the rest; head and admin edit.

## Not done / next

- Parts 3 (spare capacity) and 4 (transport time): need production load data; the page never says "spare capacity".
- The demo company gets invented specs for its CNC models (`apps/server/src/seed/demo-specs.ts`) at its next
  nightly reset (or a trial's creation); one model is left without a table load on purpose.
- No specs are loaded on Cosmos yet: the plant enters them per model. Sample sheets stay out of git (public repo).
- Gujarati: only the menu tab is translated; the rest falls back to English until a sweep.
- Checked in a browser at desktop and phone width on the demo plant with made-up specs (22 Dec): fixed the row
  count text, spec boxes now sit in a grid, utilities (compressors, generators) are left out. No e2e spec yet.
  Wireframe approval for the two pages is not recorded.

## 22 Dec follow-up

- Demo tester: "Stopped with no backup" read a green 0 while every stop's backups were unknown. Now a dash (or the
  known count, neutral) with how many are not known (`aloneFigure`, `capacity/alone.test.ts`).
