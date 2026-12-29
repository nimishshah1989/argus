# Handoff — template dropdowns and machine rows (S83 part 3, ADR 0346)

## Done

- `packages/shared/src/setup-lists.ts`: `SETUP_LISTS` (which column picks from which plant list), `SETUP_PER_MACHINE` (PM plans: one row per machine, code locked, type filled), `setupRowUntouched`.
- `apps/server/src/modules/imports/setup/template-file.ts`: the plant's template writer (dropdowns on a hidden "Argus lists" sheet, locked headings and machine codes, frozen heading row, no password). `plantLists` reads the lists.
- `routes.ts`: the template route builds the plant's file; preview skips untouched machine rows only when the file still has "Argus lists".
- Test: `apps/server/test/setup-template-lists.test.ts`. The file was also opened with openpyxl and LibreOffice (dropdown ranges, hidden sheet, locked cells read back).

## Not verified

- Opening in real Microsoft Excel (no Excel here). LibreOffice and openpyxl read it.

## Next

- After PR 1218 merges: mark list columns (▾) and locked ones (🔒) in the panel's columns table.
