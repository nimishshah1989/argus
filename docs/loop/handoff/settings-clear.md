# Settings pages clear and working (thread "Make every settings page clear and working", 29 Dec 2026)

## Done in this PR (button check)

Every button on the 21 Settings pages was clicked on a local copy of the demo as admin (1440 px), and every Add form
was filled and saved. Faults found and fixed:

- Audit pack: the eight register rows' Open buttons did nothing (`onOpen={() => undefined}`). Each now goes to the
  page holding that register's records.
- Audit pack said "34 machines have no criticality" while Settings > Machines said 0: the plant rule reads a missing
  criticality as B (`DEFAULT_MACHINE_CRITICALITY`). The pack now uses the same rule.
- Any Settings form: a grey Save gave no reason. The form now says "Fill these in to save: Team, Shift".
- Day and minute boxes took letters, which reached the server as NaN ("Invalid input: expected number, received NaN",
  "Reminds NaN days"). Kit field kind `number` (phone number pad, digits only) on group order, PM plan interval,
  minutes and meter fields, register lead days, ladder after/repeat minutes.
- Every kit table search ignores dashes, spaces and leading zeros: "TC3", "tc 03" and "CP01" find TC-03 and CP-01
  (`looseText` in `ui/v2/table-model.ts`).
- Settings > Machines showed two "Status" columns; lists with `toggle: false` no longer get the On/Off column.

Not faults (checked): Company "Upload logo" and "Save changes" stay grey until a file is picked or a field changes;
Translations Save stays grey until a translation is typed; sort headers on columns where every row is equal.

## Checked

- Local demo, admin: audit pack Open on Calibration lands on /settings/registers, PM on /analytics/pm-dates;
  Settings > Machines search "cp1" shows only CP-01; Add person shows "Fill these in to save: Name, Team"; Add group
  with Order 12 saves (201).
- Web, shared, domain and tools unit tests (5,508 pass), typecheck.

## Next

- Page explanations, machine-type tree with "all or only this one", per-machine live board switch and an approvals
  setting: one design for Nimish's approval before any screen code.
