# Coverage: Settings → PM plans, Asset registers, Duty roster, Escalation ladder (v2, `screens/v2/settings-upkeep/`)

Built from v1 `screens/settings/pm-plans-spec.tsx`, `registers-spec.tsx`, `roster-spec.tsx`, `ladder-spec.tsx` (moved here by S26-3, issue 790), e2e `pm-plans.spec.ts`, `settings-registers.spec.ts`, `settings-roster.spec.ts`, `escalation-history.spec.ts:260`, wireframe `design/wireframes/S26-settings.html` (approved). Decisions: ADR 0047 item 3.

| Item                                                                      | Source                         | v2   | Where in v2                              |
| ------------------------------------------------------------------------- | ------------------------------ | ---- | ---------------------------------------- |
| PM plans list, add, edit, checklist, next due                             | `pmPlansSpec`, `pmPlanNextDue` | same | kit `CrudPage`                           |
| PM takeaway "1 of 3 overdue (8 days)"                                     | wireframe                      | new  | `pmTakeaway`                             |
| Asset registers (AMC, warranty, legal, calibration), remove with a reason | `registersSpec`                | same | kit `CrudPage`                           |
| Registers takeaway "TC-56 warranty ends in 6 days"                        | wireframe                      | new  | `registerTakeaway` (by `watchOf`)        |
| Duty roster lines, "Copy to the next 7 days"                              | `RosterScreen`                 | same | kit `CrudPage` + the copy action         |
| Roster takeaway "1 gap, C shift Sun 29-Nov"                               | wireframe                      | new  | `rosterGaps` (L1 per day × active shift) |
| Escalation ladder rules                                                   | `ladderSpec`                   | same | kit `CrudPage`                           |
| Ladder takeaway "High with no answer reaches L2 at 15 min, L3 at 45 min"  | wireframe                      | new  | `ladderSteps` (High = S1)                |

Notes (wireframe questions, block nothing; ADR 0044: built as drawn):

- Known v1 gap kept, not fixed: roster and ladder people lookups read the admin-only `/api/v1/people`, so a head sees ids, not names.
- The wireframe's "High" is severity S1, the most urgent; every active `ack_missed` rule applies to an S1 ticket.

- 22 Dec sweep: the duty roster, escalation ladder and asset register pickers leave out sign-in seats (a person whose only login is the live board or the admin, `systemOnly` on `/config` people).

- 23 Dec (design rhythm, upgrade 13): on a desk the grey line under a row's name, which only repeats the row's own columns, is cut to one line, so a row is two lines high (People rows 190 px to 57 px). The phone keeps the whole line. Nothing removed.

## PM types (Bhaven PM30 and PM31, 23 Dec 2026; ADR 0278; Nimish approved the screen on the card "Approve all four")

| Item                                                      | Source            | v2  | Where in v2                                                        |
| --------------------------------------------------------- | ----------------- | --- | ------------------------------------------------------------------ |
| The list of PM types, kept by the admin                   | Bhaven PM31       | new | Settings > PM types, one row a type                                |
| Machine categories a type is for                          | Bhaven PM31       | new | Tick boxes on the type's form                                      |
| How often, minutes it takes, who does it, points to check | Bhaven PM30       | new | The same form                                                      |
| "Ask production for the day"                              | PM11, ADR 0278    | new | A tick on the form, off by default                                 |
| Switch a type off and on                                  | ADR 0278          | new | Button on the row; nothing is deleted                              |
| Minutes the full PM takes                                 | Bhaven PM30, PM32 | new | "Minutes it takes" on Settings > PM plans, and on the machine page |

## PM setup (Nimish, 23 Dec 2026; ADR 0278, second addendum). The same page, renamed from "PM types"

| Item                                                      | Source                    | v2    | Where in v2                                                       |
| --------------------------------------------------------- | ------------------------- | ----- | ----------------------------------------------------------------- |
| The list of PM types, add, edit, switch off and on        | PM types                  | moved | "PMs of <kind>", for the kind picked at the top; the admin's      |
| Machine categories a type is for                          | PM types                  | same  | Tick boxes on the form; the picked kind is ticked first           |
| How often, minutes, who does it, ask production           | PM types                  | same  | The same form                                                     |
| Points to check                                           | PM types, a text box      | same  | One row a point; pasting a list still makes a point of every line |
| Measurements with unit and limits; "Must be done"         | Nimish, 23 Dec            | new   | On each point                                                     |
| The kind's full PM beside its other PMs                   | Nimish, 23 Dec            | new   | First row; also still on Settings > PM plans                      |
| Which machines have a PM, and why one is left out         | Nimish, 23 Dec            | new   | "Machines and dates" on each PM; head and admin                   |
| The next date of a PM on each machine, typed or filled in | Nimish, 23 Dec            | new   | The same list: one day for all, or spread over the round          |
| Days that ask too much                                    | ADR 0278, second addendum | new   | Named above the list before the save                              |
| What comes next on each machine                           | Nimish, 23 Dec            | new   | Table under the PMs                                               |
| The bigger PM covers a smaller one                        | Nimish, 23 Dec            | new   | A tick on the form                                                |

## Upload PM plans and checklists (29 Dec 2026; ADR 0345; wireframe S83, Nimish approved "Approve, build it")

| Item                                                                  | Source        | v2  | Where in v2                                     |
| --------------------------------------------------------------------- | ------------- | --- | ----------------------------------------------- |
| PM plans: Download template, Upload, preview before anything is saved | S83, ADR 0345 | new | Upload panel above the PM plans list (admin)    |
| PM plans file covers the full PM and every PM type, with Hours        | ADR 0345      | new | Template columns listed on the panel            |
| PM setup: checklist file, one row a point (must do, unit, min, max)   | S83, ADR 0345 | new | Upload panel on PM setup (admin)                |
| A file never removes or renumbers a point                             | ADR 0345      | new | Server rule; the preview shows new/changed/same |

Nothing removed. Add one stays the list's own Add button.

- 29 Dec (settings button check): day and minute boxes (PM interval, minutes, meter, lead days, ladder after and repeat)
  take numbers only, so a typed letter can no longer save as "NaN"; a grey Save names the fields still empty. Nothing
  was removed.

- 29 Dec (ADR 0345, S83, second PR): on PM plans, Add PM plan moves into the upload panel beside Download template and Upload, with the template's columns and two sample rows under them. Nothing removed.

## Services (Nimish, 29 Dec 2026; S82, ADR 0343). The Asset registers page, renamed; same address `/settings/registers`

| Item                                                          | Source                | v2    | Where in v2                                                                |
| ------------------------------------------------------------- | --------------------- | ----- | -------------------------------------------------------------------------- |
| Every line, search, add, edit, remove with a reason           | Asset registers       | same  | "All service lines" under the cards; kit `CrudPage`                        |
| Takeaway line                                                 | wireframe S26         | moved | One line: lines, machines, inside their reminder, expired (`servicesLead`) |
| The company's AMC and warranty, legal test, calibration types | Bhaven's tool, 29 Dec | new   | One card per heading; add a type, switch off and on (never deleted)        |
| A legal test's form and months                                | Bhaven's tool, 29 Dec | new   | On the legal type                                                          |
| Remind days per heading                                       | Bhaven's tool, 29 Dec | new   | On each card; saving writes every line of that heading                     |
| Upload a services file, download the template                 | Nimish, 29 Dec        | new   | Card under the headings (same step as company setup)                       |
| Add and change a line on a machine                            | Nimish, 29 Dec        | moved | Machine page card (see machine.md); this page keeps the full list          |

## Design sweep, 29 Dec 2026

Polish only (Nimish, 29 Dec 23:27 IST: "fix this cosmetic stuff", nothing moves): headings, card widths, alignment, spacing and date wording. Nothing on this screen was moved, renamed, added or removed.

Round 7 (30 Dec): PM plans dates leave out the year when it is this year ("21 Dec"), like PM types and the Audit trail; a date in another year keeps it ("10 Feb 2027"). Wording only.
