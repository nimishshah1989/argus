# Manpower planner (S40) — spec note

Reference: Bhavin's Manpower Planner v0.9.0, every tab (`bhavin/planner-read/*.png` in the project files). ADR 0100. Approval of the wireframe: ADR 0083 covers a screen that follows his tool; it is not recorded in `design/approved.json` by this build, that record is Nimish's.

| Bhavin's planner                                                                | Argus (`/analytics/planner`, under "Is the team coping")                                                                                                                                                          |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Seven tabs: Board, Smart plan, Gaps, People, Checks, Plans & rotation, Settings | The same seven, in his order                                                                                                                                                                                      |
| Board: cell and role filters, quick filters, three shift tiles, machine hours   | Same, plus a Team filter (production, maintenance)                                                                                                                                                                |
| Board: a bar per person on a time axis, drag to place                           | A day-line timeline (a bar per person on the ruler, red dashed vacant blocks) with a table view: position by shift, the people of each shift, "Place a person" picker, hours 8 / 10 / 12, "Take off". No drag yet |
| Board: "+ Position"                                                             | Settings, "Add a position" (a machine from the plant's own list, or a post without one)                                                                                                                           |
| Board: "Place by allotment"                                                     | Not built. The Smart plan covers the same need                                                                                                                                                                    |
| Board: Approve board, Print, Collapse all, Expand all                           | Same. Approve is on Plans and rotation, with the name of the approved plan shown above every tab                                                                                                                  |
| Undo (40 steps, in the page)                                                    | Same, 40 steps, in the page; an undo never overwrites somebody else's later change                                                                                                                                |
| Smart plan: 8 h, 12 h pairs, two machines, both; compare and apply              | Same four plans and his figures (63% now, 71% with two machines on his data); "Put on the board"                                                                                                                  |
| Gaps: need, placed, vacant by cell and shift; unplaced people                   | Same, plus planned overtime per person against the weekly limit of the team                                                                                                                                       |
| People: the survey answers per person                                           | Same fields, edited here; name, team and "has left" stay on the People settings page                                                                                                                              |
| Checks                                                                          | 17 of his checks plus "Overtime over the limit". Not carried: name-similarity and HR-list checks, "placed outside home cell"                                                                                      |
| Plans: save, load, compare, delete; rotation forward or backward with a preview | Same, plus Approve and Lock for a period of days (one locked plan per day)                                                                                                                                        |
| Settings: shifts, roles, sections, machines, data backup                        | Shifts, rules, positions. Machines come from Argus's machine list. No backup button: the server holds the data                                                                                                    |
| Data lives in one browser                                                       | On the server: several planners, one board, every change in the audit trail                                                                                                                                       |
| Per-user cell scope for editors                                                 | Not built: a personal login has no cell yet                                                                                                                                                                       |

Who may do what: a supervisor, a head, the plant head and an admin see it. A supervisor, a head and an admin change the board. A head, the plant head and an admin approve and lock. A head and an admin change the settings and positions.

Not verified with the plant: the Gujarati wording, the weekly overtime limits (none is set by default), six working days a week (the default).

## Bhaven's review row 67 (20 Dec 2026, ADR 0203)

| Item                                                        | Source                       | v2  | Where in v2                                                                                                |
| ----------------------------------------------------------- | ---------------------------- | --- | ---------------------------------------------------------------------------------------------------------- |
| General shift: a fourth shift nobody rotates into or out of | new (Bhaven's review row 67) | new | Planner > Settings: "Add the General shift", "Rotates with the others" per shift; rotation leaves it alone |

## One forgiving search (29 Dec 2026, ADR 0353)

| Item                                              | Source                     | v2    | Where in v2                                                              |
| ------------------------------------------------- | -------------------------- | ----- | ------------------------------------------------------------------------ |
| People tab search forgives codes, order and typos | Nimish, thread 29 Dec 2026 | Built | People tab search box: best match first, as every Uptimo search (shared) |

- Design sweep round 2, 29 Dec (polish only, nothing moved): short tables fill their card; a Smart plan row's second line sits under its name; Gaps by cell says why it is empty; Checks lists short names in columns and draws no empty bullet for a count-only check; form fields on a computer are as wide as what they hold (shift code, times, plan name and days).
- 30 Dec (design sweep round 4, polish only): the lead line counts in the right number ("1 person", "1 position"). Nothing moved or removed.
