# Spares: coverage (S72, ADR 0090)

No v1 page: spares are new in Argus (Bhavin's tool has no spares page; he named them "completely missing, on purpose",
14 Dec). The source compared is ADR 0090 and the first build of 14 Dec, whose code was lost; only its screenshots
survive (`/mnt/project-files/spares/`). v2: `screens/v2/spares/`, live at `/spares`, on the spares routes of PR 956.

| Item (ADR 0090 / first build)                                   | Source            | v2     | Where in v2                                                                          |
| --------------------------------------------------------------- | ----------------- | ------ | ------------------------------------------------------------------------------------ |
| Spare list with stock now, minimum, low and below-zero state    | ADR §3, §8; shots | better | Stock tab: tiles first, then the takeaway, worst rows first, bar in the stock cell   |
| Filter chips All / Low / Critical                               | shot page-stock   | same   | Stock tab table chips, plus "Names waiting"                                          |
| Empty state when no stock file was ever loaded                  | coordinator brief | new    | Stock tab: says stock arrives by the SAP upload, button to SAP files                 |
| Names typed on jobs wait for the stores; merge or accept as new | ADR §5            | same   | Names to match tab: suggestions as buttons, search another spare, code + accept      |
| Collect spellings from old reports                              | ADR §6            | same   | Names to match tab: "Collect names from old reports"                                 |
| Used by spare, machine and problem for a period; cost if priced | ADR §10; shot     | better | Used tab: tiles, takeaway, ranked bars with the half marked, spend only with a price |
| Jobs that waited for a spare                                    | ADR §8            | same   | Used tab: tile and ranked bars by machine                                            |
| Critical candidates (3 jobs in 90 days or a wait), yes or no    | ADR §8            | same   | Critical list tab                                                                    |
| Stock file: upload, columns chosen by the plant, check, load    | ADR §1, §2        | same   | SAP files tab: choose file, map columns, preview with state chips, Load N rows       |
| Consumption file out, each line once, download again by time    | ADR §7            | same   | SAP files tab: lines waiting, Download, earlier files listed                         |
| Close-out picker: search, stock shown, quantity, typed name     | ADR §4, §5, §9    | same   | Ticket report step: "Spares used" card replaces the spare text box                   |
| Below-zero needs a reason from the fixed list                   | ADR §4            | same   | Picker: the refusal shows the reason list and "Use anyway"                           |
| Remove a line (not once sent to the stores)                     | ADR §7            | same   | Picker: Remove on each unsent line                                                   |
| Spares on a closed job (a forgotten spare)                      | ADR §9; shot      | same   | Ticket page: the same card under the breakdown report                                |
| Spares on the menu                                              | first build       | same   | Rail entry Spares, between PM and Team, opens `/spares`                              |

## Stock file refusals (bug sweep, 22 Dec 2026)

- When a code is on two rows the server refuses the whole file, so "Load N rows" now reads "Load 0 rows" and is off; the rows already say to add them up and upload again.
- A refusal on any spares tab shows the server's own sentence, not "ApiError validation 422 ..."; a lost connection shows "Could not reach the server".

| Item                                  | Source           | v2   | Where in v2                     |
| ------------------------------------- | ---------------- | ---- | ------------------------------- |
| Load count honest when a code repeats | bug sweep 22 Dec | same | SAP files: Load button          |
| Refusals in plain words               | bug sweep 22 Dec | same | every spares tab's error notice |

- 22 Dec sweep: a stock file never changes a known spare's unit (SAP's "EA" or "L" no longer replaces the plant's "nos" or "litre"); the file's unit only names a new spare. A unit difference alone is not a change in the check.
