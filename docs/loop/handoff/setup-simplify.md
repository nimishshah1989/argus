# Setup simplification (Bhaven's call, 29 Dec 2026)

## Done in this PR

- Settings lists (`CrudPage`): the add/edit form drew its drawer in the page flow, below the list. On Logins (20+ rows)
  Edit on row 6 opened a form about 1,100 px down, out of sight. `crud.css` now places an open form over the page like
  a detail (ADR 0170), with Back.
- `CrudPage` reads `?add=<spec key>&<field>=<value>`: opens Add filled in, then cleans the address.
- Every Settings list on the same kit (People, Logins, Machines, PM plans, Asset register, roster, ladder) gets the
  form-in-view fix; the settings-people scope note is plan-only, so it is recorded here instead.
- Machine page "Add or change" (AMC and compliance) links to `/settings/registers?add=registers&machineId=<id>`.

## Checked

- Local demo as admin, 1440 px: Logins Edit on row 7 shows the form at once; Back closes it. Machine CP-01
  "Add or change" opens Add register item with Machine = CP-01.
- Web unit tests for ui, machine, settings-upkeep, settings-people (666 pass), typecheck, lint, ui:check.

## Next

- The rest of the call (AMC/legal/calibration types with reminders, people + logins + access in one place, Desk vs
  analytics access groups, upload templates with dropdowns and column matching, the setup tree) needs screen designs
  first; see the thread.

## Blocked

- Nothing.
