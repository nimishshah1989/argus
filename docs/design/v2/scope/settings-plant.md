# Coverage: Settings → Machines, Groups, Shifts (v2, `screens/v2/settings-plant/`)

Built from v1 `screens/settings/plant-specs.tsx` and `machine-production.tsx` (deleted by S26-2, issue 789), e2e `settings-plant.spec.ts` and `settings-production-data.spec.ts`, wireframe `design/wireframes/S26-settings.html` (approved). Decisions: ADR 0046 d5, ADR 0047 item 2.

| Item                                                                           | Source                   | v2      | Where in v2                                                                                                                                  |
| ------------------------------------------------------------------------------ | ------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Machines list: code, type, segment, cell, criticality, status, production data | `machinesSpec`           | changed | kit `CrudPage`; Code / Type / Criticality / Status first, every other v1 column kept on the page (the wireframe's per-row fold is not built) |
| Add / edit / switch off a machine                                              | `machinesSpec`           | changed | edit and switch off stay; **Add** is the Machines register's form (link `?add=machine`)                                                      |
| "Not counted in production data" switch                                        | `machine-production.tsx` | same    | same route; "Not counted" tag on the row                                                                                                     |
| Machines takeaway "9 of 126 have no criticality; 3 not counted"                | wireframe                | new     | `machinesTakeaway`                                                                                                                           |
| Segments and groups: code, name, order, shown on board                         | `groupsSpec`             | same    | kit `CrudPage`, Segment and group / Machines / Shown first                                                                                   |
| Groups takeaway (biggest group)                                                | wireframe                | new     | `groupsTakeaway`                                                                                                                             |
| Shifts: code, name, starts, ends, crosses midnight                             | `shiftsSpec`             | same    | kit `CrudPage` with Hours and a "Crosses midnight" tag                                                                                       |
| Shifts takeaway "3 × 8 h = 24 h against 16 production hours"                   | wireframe                | new     | `shiftsTakeaway`                                                                                                                             |
| Empty lines                                                                    | v1 specs                 | same    | kit empty state                                                                                                                              |

Notes (wireframe questions, block nothing; ADR 0044: built as drawn):

- Q2: shift hours (24) vs the profile's production hours (16): both numbers shown, nothing decided.
- Q4: counts the page did not show before (no criticality, not counted) are computed from the list the page already loads.

- 22 Dec sweep (Nimish, "fix all pending points"): the page kept a second, older Add machine form (free-text type, no category or capacity). Its Add machine button now opens the Machines register with its Add machine already open, so the plant has one form. Nothing is lost: editing and switching off stay here.

- 23 Dec (design rhythm, upgrade 13): on a desk the grey line under a row's name, which only repeats the row's own columns, is cut to one line, so a row is two lines high (People rows 190 px to 57 px). The phone keeps the whole line. Nothing removed.

## Upload machines on the Machines list (29 Dec 2026; ADR 0345; wireframe S83)

| Item                                                       | Source        | v2  | Where in v2                                  |
| ---------------------------------------------------------- | ------------- | --- | -------------------------------------------- |
| Machines: Download template, Upload, preview before saving | S83, ADR 0345 | new | Upload panel above the Machines list (admin) |

Nothing removed. The same template and preview as company setup step 4.

- 29 Dec (settings button check): Machines drops the second "Status" (On) column, since a machine is not switched off
  here; group Order takes numbers only; list search finds TC-03 from "TC3", "tc 03" or "TC03". Nothing was removed.

29 Dec 2026 (ADR 0345, S83, second PR): Machines, Segments and groups (the Groups file) and Shifts show the panel in S83's layout: the list's own Add button first, then Download template and Upload, then the template's columns with two sample rows. A login that may not load files sees only the Add button, as before. Nothing removed.

- 29 Dec (settings explained): the Shifts line rounds hours to one decimal ("29.0 h", not "29.016666666666666 h"). Nothing removed.

- 29 Dec (S85, ADR 0348): Machines has a "Live board" switch on every row, and ticking many machines offers "Show on
  live board" and "Hide from live board" beside the production switches. A hidden machine leaves the live board only;
  its breakdowns still count everywhere else. Nothing removed.

- 29 Dec (Nimish's screenshot): the production switch is on when the machine is counted and says "Counted" or "Not
  counted"; it used to read "Not counted in production data" beside every off switch. The line above the list says
  what it is about. Nothing removed.

Round 3 of the design sweep (29 Dec 2026, polish only, nothing moved or removed from the page): see docs/loop/handoff/settings-polish.md.

Round 5 of the design sweep (29 Dec 2026): a company with no machines sees "No machines yet." on the first step instead of a blank page.

## Add from photos (30 Dec 2026, ADR 0380)

| Item                    | Source   | v2  | Where in v2                                                          |
| ----------------------- | -------- | --- | -------------------------------------------------------------------- |
| Add machine from photos | ADR 0380 | new | `/settings/machines?photos=new` opens S91 inside Settings > Machines |

Nothing moved or removed; the step cards and the head's buttons are unchanged.

30 Dec 2026 (ADR 0410): `?photos=` and S91 are removed at Nimish's word; the machine and nameplate photos are on the Add machine form instead. The step cards are unchanged.
