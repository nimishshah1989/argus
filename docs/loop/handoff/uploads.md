# Upload or add one on every list (S83, ADR 0345)

## PR 2 (S83 layout on every list with a template)

- `CrudPage` takes `tools` (seed): the page's own row in place of its Add button. `UploadPanel` puts the list's Add
  first, then Download template and Upload, then the template's columns (help on hover) and two sample rows
  (`SETUP_SAMPLES` in `@uptimo/shared/setup`, checked by `packages/shared/test/setup-samples.test.ts`).
- On PM plans, Machines, Segments and groups (Groups file), Shifts and Glossary. Not yet on People: the People page
  was being rebuilt in parallel (PR 1214); add it there next. Segments has a template but no panel of its own yet.
- Non-admins see only the Add button, as before.

## PR 1

## Done in this PR

- PM plans file covers every PM type: new columns `PM type` and `Hours`; `Plan name` and `Every (days)` no longer
  required columns (a new full PM still needs `Every (days)`). A PM type row updates that machine's row of the type
  (frequency, time, last done) with an audit line; an unknown type or one the machine's type does not take cannot load.
- New setup step `pm-checklists`, one row a point (machine type, PM type, section, point, must do, unit, min, max).
  Points match by words; a match is corrected in place, a new point goes at the end; a file never removes or renumbers
  a point. Full PM points need the machine type's shared plan first (a PM plans row with no machine code).
- One shared upload panel (`screens/v2/setup/Upload.tsx`): company setup cards, PM plans, PM setup and Machines. Admin
  only, as the setup routes are.
- Runner kit split out of `steps.ts` (`step-kit.ts`); PM runners in `steps-pm.ts`; `load` now gets the caller.

## Checked

- `apps/server/test/setup-pm-files.test.ts` (new, 4 tests) + `setup-templates.test.ts` + `pm-plans-load.test.ts`:
  24 pass on Testcontainers Postgres. Typecheck, lint, precheck guards.
- Gallery `board-settings-order` (both sizes, light and dark): 6 pass with the panel's three controls added to
  Machines, PM plans and PM setup (seed). Screenshots on the invented gallery plant in the project files.

## Over existing plans

- A file over plans or checklists that already exist is previewed row by row before anything is saved: new,
  changed (the columns that change), already there (skipped), cannot load (why). Load writes only what the preview
  showed; the test loads the same file twice (all "same") and a corrected file ("change" on Max only).

## Next

- PR 2: on every other list with a template, the panel in the S83 layout (Add one beside Download and Upload, the
  columns as a table with two sample rows).
- PR 3: dropdowns from the plant's own lists and locked columns in the downloaded Excel.
- PR 4: column matching for a company's own file (plain rules, ticked columns only, layout remembered).
- Not done: a `First date` column for PM plans (dates stay on PM setup).

## Blocked

- Nothing.
