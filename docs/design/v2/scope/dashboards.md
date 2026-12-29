# My dashboard: scope note (T8, ADR 0120 to 0122)

New screen, not a redesign: there is no v1 page to cover. It follows the Home dashboard of Bhavin's tool (the page his
tool opens on: counts of machines and breakdowns, the bubble chart, the costliest problems) and adds what Nimish asked
for on 14 Dec: a person chooses the cards. Wireframe `design/wireframes/S70-my-dashboard.html`. Live at
`/analytics/today/dashboards`.

| Item                                                                 | Source                       | Built | Where                                                                                  |
| -------------------------------------------------------------------- | ---------------------------- | ----- | -------------------------------------------------------------------------------------- |
| A dashboard of the plant's main numbers on opening                   | Bhavin's Home                | yes   | The role's standard dashboard (six roles, `DEFAULT_DASHBOARDS`)                        |
| Every Home figure available as a card                                | Bhavin's Home                | yes   | The 20 `dashboard.*` figures, each a catalogue card                                    |
| Every other figure and the 13 insights available as cards            | plan, T8 brief               | yes   | 72 catalogue cards ; a test draws each from the engine's real reply                    |
| Add, remove, move, resize                                            | Nimish 14 Dec, T8 brief      | yes   | "Change cards": catalogue drawer, handles, arrow keys                                  |
| A filter per card                                                    | T8 brief                     | yes   | Card settings: shape, years, page, number, table, column, row, how many rows           |
| Save, cancel, reset to the standard                                  | T8 brief                     | yes   | Save and Cancel in the bar; "Put back the standard cards" under Share                  |
| Several dashboards per person, one that opens first                  | T8 brief                     | yes   | Picker; "Open this one first"                                                          |
| Share read-only with a role, forbidden cards left out for the reader | T8 brief                     | yes   | Share drawer; the server cuts by the reader's role and the page says how many were cut |
| Admin sets a role's standard                                         | plan                         | yes   | Share drawer, admin only                                                               |
| Every card opens the page that explains it                           | T8 brief                     | yes   | The card's door; a test checks each destination exists                                 |
| Rearranging on a tablet or phone                                     | not asked                    | no    | Cards stack under 1024 px; add, remove and settings still work                         |
| Menu entry for technicians and the wall screen                       | not asked; locked flows      | no    | The page opens for them by address; the entry is Nimish's call (ADR 0122)              |
| Dashboard as the landing page of Today                               | T8 brief ("the entry point") | no    | A tab instead, so the approved inbox stays first; Nimish's call (ADR 0122)             |

## Bhaven's review, 19 Dec 2026 (row 3)

| Item                         | Source   | v2  | Where in v2                                                      |
| ---------------------------- | -------- | --- | ---------------------------------------------------------------- |
| My dashboard tab under Today | ADR 0122 | yes | Moved to Park for later (`/analytics/park`), same page and route |

## Park for later off the menu (23 Dec 2026; ADR 0320)

| Item                | Source         | v2  | Where in v2                                                             |
| ------------------- | -------------- | --- | ----------------------------------------------------------------------- |
| My dashboard way in | Park for later | yes | Profile menu, first row (admin, head); same page and route; marks Today |

## One forgiving search (29 Dec 2026, ADR 0353)

| Item                                                  | Source                     | v2    | Where in v2                                                     |
| ----------------------------------------------------- | -------------------------- | ----- | --------------------------------------------------------------- |
| Widget catalogue search forgives word order and typos | Nimish, thread 29 Dec 2026 | Built | "Add a widget" search: best match first, as every Uptimo search |
