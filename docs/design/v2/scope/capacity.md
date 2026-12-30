# Capacity by size: coverage (ADR 0280)

New screen, no v1 page: Nimish's parts 1 and 2 (thread "Show machine capacity by size", 22 Dec 2026). Parts 3
(spare capacity) and 4 (transport time) were not asked for in this build. v2: `screens/v2/capacity/`, live at
`/analytics/capacity` (Machines menu) and `/analytics/capacity/models/:key`.

| Item (ask)                                                      | Source                    | v2  | Where in v2                                                                   |
| --------------------------------------------------------------- | ------------------------- | --- | ----------------------------------------------------------------------------- |
| Upload a machine's spec document; its specs get saved           | Nimish 22 Dec, part 1     | new | Model page: read a PDF kept on a machine, tick each value, Save               |
| A person confirms each value before it is saved                 | Coordinator brief, 22 Dec | new | Read values arrive unticked; only ticked or typed values are sent             |
| Scanned sheets and photos: typed in, not sent to AI (ADR 0007)  | Coordinator brief, 22 Dec | new | Sheet reader says "scan, type the values"; every spec has its own box         |
| Model names typed inconsistently match one model                | Coordinator brief, 22 Dec | new | Models table groups machines by model key; other spellings on the model page  |
| Missing specs left blank and shown as missing, never guessed    | Coordinator brief, 22 Dec | new | Models table "Specs missing" with the keys; finder answers "specs missing"    |
| Search by part size and weight                                  | Nimish 22 Dec, part 1     | new | "Find a machine for a part" panel (block or round)                            |
| Fleet grouped by size                                           | Nimish 22 Dec, part 1     | new | Sizes table: kind, size, models, machines, machines able to take it           |
| Backups that could take a stopped machine's work                | Nimish 22 Dec, part 1     | new | Open breakdowns table with backups; figure "Stopped with no backup"           |
| Machine hours lost by size from downtime and PM                 | Nimish 22 Dec, part 2     | new | Sizes table hours columns; figure "Hours lost to breakdowns and PM"; 1/3/12 m |
| Sizes that depend on very few machines                          | Nimish 22 Dec, part 2     | new | Figure "Sizes on one or two machines"; thin sizes marked in the Sizes table   |
| Which breakdowns matter most because no other machine that size | Nimish 22 Dec, part 2     | new | Open breakdowns sorted by backups, fewest first                               |

- Design sweep, 29 Dec (polish only, nothing moved): a breakdown's backup list folds after 12 machines behind "+N more", which shows the rest; "Specs by model" fills the page width like the cards above it.
- 29 Dec (design sweep, polish only): times print on the 24-hour clock like the rest of the app ("19:04", not "07:04 pm"). Nothing moved or removed.
- 30 Dec (design sweep round 5, polish only): a company with no machines sees, in Your fleet by size and Specs by model, what fills them (it said "Nothing matches" and "Open a model below" with no model). Nothing moved or removed.

## Values found online (30 Dec 2026, ADR 0380)

| Item                              | Source   | v2  | Where in v2                                                                                   |
| --------------------------------- | -------- | --- | --------------------------------------------------------------------------------------------- |
| A spec's source when found online | ADR 0380 | new | Model page: "found online on the maker's page, <site>" (or a dealer listing) beside the value |

Nothing moved or removed.
