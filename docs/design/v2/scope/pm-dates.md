# PM dates: coverage (ADR 0095 on screen)

New screen, no v1 page; the PM calendar (`/analytics/pm`) stays as it is. Route `/analytics/pm-dates`, for every role holding `pm.view` (technician, supervisor, head, plant head, admin). Server: PR 954, unchanged. Spec: ADR 0095 and the 14 Dec transcript (PM workflow to production: 15-day notice, confirm and lock, assign, checklist); Bhavin's tool has no PM workflow page to copy. Approval: Nimish, project thread 15 Dec 2026 06:20Z ("you have my approvals for all screen ... get them all live"), and ADR 0083.

| Item                                                                                      | Source                       | v2        | Where in v2                                                                                                                 |
| ----------------------------------------------------------------------------------------- | ---------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------- |
| What is wrong first: due soon, not agreed by production, agreed with nobody on it, missed | Nimish 13 Dec (issues first) | new       | Headline line and three pills                                                                                               |
| The dates by where they stand, and "Needs you" for the signed-in login                    | ADR 0095 point 1, 5          | new       | Segmented lists with counts; opens on "Needs you"                                                                           |
| Production agrees the day or names another                                                | ADR 0095 point 2             | new       | Drawer: "Agree this day", "Name another day"                                                                                |
| Next-best day when a date moves                                                           | transcript                   | new       | Day picker: three working days with the fewest other PMs, nearest the planned day, never a day the machine already has a PM |
| Maintenance moves, locks, unlocks, cancels (with a reason)                                | ADR 0095 points 1, 3         | new       | Drawer buttons                                                                                                              |
| People on a PM (lead and support)                                                         | ADR 0095 points 4, 14        | new       | People picker from the planner's maintenance team                                                                           |
| Start the job by hand                                                                     | ADR 0095 point 6             | new       | "Start the job now" from the day less the plan's tolerance                                                                  |
| The plan's checklist                                                                      | transcript                   | new       | Checklist panel (maintenance planners; points and readings as the phone shows them)                                         |
| Every move, who and why                                                                   | ADR 0095 point 10            | new       | History panel from the audit trail                                                                                          |
| PM dates on the phone floor app                                                           | brief                        | not built | Bhavin's phone app has no PM confirm flow; locked phone flows need Nimish                                                   |
| Plant holidays in next-best days                                                          | -                            | not built | The server has no holiday list; a holiday can still be offered                                                              |
| Plan name per date (15 Dec fix)                                                           | PR 976                       | built     | Column when the list mixes plans; one line above the list when every date has the same plan (the loaded workbook)           |
| Cell under the machine (15 Dec fix)                                                       | PR 976                       | built     | Reads "Cell 7", not a bare number                                                                                           |
| How often the plan comes round (15 Dec, Nimish's screenshot)                              | ADR 0148                     | built     | "How often" column: Weekly, Monthly, Quarterly and so on, with the exact days under a named rhythm                          |
| When the machine was last done (15 Dec, Nimish's screenshot)                              | ADR 0148                     | built     | "Last done" column: the newest done date, or the plan's record when newer, and how many days ago                            |

## Bhaven's 22 Dec PM4 and PM5

| Item                                                                 | Source     | v2   | Where in v2                                                                        |
| -------------------------------------------------------------------- | ---------- | ---- | ---------------------------------------------------------------------------------- |
| PM compliance and Schedule compliance at the top of the PM page      | Bhaven PM4 | new  | First two tiles in the tile row, before Due soon; each opens Planned work          |
| Crowded PM days and PM jobs in view                                  | Bhaven PM4 | same | Stay on Planned work                                                               |
| PM load chart hover: the machines with a PM that day and their stage | Bhaven PM5 | new  | Hover on a day of "Where the PM load piles up": the count line, then one line each |

- PM24 (Bhaven 22 Dec): a done date's row shows "Download PM report (PDF)" under its job number.
- 23 Dec: the status pill of a date reads by phase in the same colours as the PM calendar: waiting for approval
  (amber, clock), agreed (blue), in progress (blue, wrench), done (green, tick), late (red, alert). A late date
  says so in words ("Confirmed, late"). A date with a job links to it ("Open the job PM-…").
- 23 Dec (check of 1163): one PM compliance figure (the calendar's); "How PM went" counts Missed PM in place of a
  second on-time rate; "Machine down (BD-…)" on the status pill of a held-up date, its overdue row and its page; a
  done date's page has the PM report PDF; the page keeps to a phone's width (wide tables scroll inside their card).
- 23 Dec (Nimish on the demo): "Start the job now" goes straight to the job, which opens on its checklist; a date
  whose job is under way shows one main button, "Fill in the checklist"; once a date has its job the plan's points
  fold under "See the points" (a preview; they are ticked on the job).
- 23 Dec (Nimish on the demo, design rhythm round 3, ADR 0313): each row's "Open" is a small blue button with an
  arrow at the table's right edge, pinned there when the table scrolls (the arrow alone on a phone); the list fills
  its card; "Open the job" on a date's page is a small button.
- 23 Dec (Bhaven's review PM1): the same ISO number and title bar as the PM calendar sits at the top. The date
  page's button that picks the crew reads "Choose people", so it no longer shares its name with the People field.
- 23 Dec: a date whose job is raised reads "Not started", "Being worked" or "Paused", the job's own state (was "Job
  open" for all three).
- 23 Dec, later (Nimish): "Machine down" is removed from the status pill, the overdue list and a date's page. An overdue
  row past its last allowed day reads its stage with "late", in red.
- 23 Dec (Bhaven PM11, ADR 0316): a date's page shows "Requests from production" with their answers, and production can
  write one there too, as on the Floor.
- 23 Dec (roles check): "Start the job now" also starts the work for the person who pressed it, unless other people were
  put on the date. Nothing was removed.
- 23 Dec (demo check): the stage words are the PM flow board's own columns, on every PM screen: "Waiting for production",
  "Approved", "Scheduled", "Being worked", "Paused", "Done", "Missed". This replaces "Waiting for approval", "Agreed",
  "Locked" and "Not started"; a raised job nobody has started reads "Scheduled". Tiles and lists follow.
- 23 Dec (ADR 0278): a date of a PM type that does not ask production has no "Confirm" or "Unlock": it is Scheduled as it
  is made and "Move" stays offered. Every other date is unchanged.

- Design sweep, 29 Dec (polish only, nothing moved): dates read day first ("6 Jul 2026", "Mon 28 Dec"), never month first; the tables fill the page width; "1 day after" is singular; the document title keeps its capitals (Bhaven's row 24) and its Edit sits beside it when there is no form number.
- 29 Dec (design sweep, polish only): times print on the 24-hour clock like the rest of the app ("19:04", not "07:04 pm"). Nothing moved or removed.
- 29 Dec (design sweep): PM results print their dates as "06-Jul-2026", like the tables.
