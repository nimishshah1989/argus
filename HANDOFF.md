# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## Bhaven's review (rows outside the Desk) — this PR: batch 5b, register document number and old export (rows 24, 34)

- `audit.forms` gets an optional `title`; `/config` carries `docHeads` (number + title per register, only when set) via `docHeadsOf` in plant/service.ts.
- `GET /api/v1/reports/workbook.xlsx?part=machines` (`machineSheets` in workbook-route.ts): the five register sheets headed company / title / `DOC. NO.- n` / list title, as the 14 Dec old export (checked). Test `apps/server/test/machines-export.test.ts` (Docker).
- Web `screens/v2/doc-head/`: `DocHeadBar` (pure), `DocHead` (reads config, edit form for `settings.lists`), `ServerExcel`. Register live page = `machines-register/Live.tsx`. Breakdown log can reuse it with register `breakdowns` (Desk thread, row 51).
- Fixed a real bug: CNC Machine Master rows printed Year, Date, Power, Location, Cell under the Controller columns (domain exports/workbook.ts); test `packages/domain/test/register-sheet-columns.test.ts` reads each value by header name.
- Seed `plan/review-b5b-seed`: ADR 0208 only.

## Done before

- PR 1019 (batch 1), 1021 (batch 2 Today), 1022 (batch 3 Settings), 1023 (batch 4 tables scroll), 1027 (row 40 Back keeps the place), batch 5a register layout.

## Next

- 5c: add machine (36), register drill-downs (31), timeline hover (35), factory map (38).
- Batches 6, 8, 9. Rows on hold: 11, 27, 28, 30, 49, 68, 77; proposals owed for 19, 80, 81.
- Not checked in a browser on Cosmos: Back on a phone (touch stops the scroll restore by design).
