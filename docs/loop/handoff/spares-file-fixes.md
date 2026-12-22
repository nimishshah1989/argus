# Handoff: spares stock file fixes (22 Dec 2026)

- Tested with an invented SAP stock file (title rows, a code on two storage-location rows, -3, blank, "abc", "1,250.500", a totals row, a Gujarati name, two new codes) on a local demo.
- Fault 1: the check said "Load 5 rows", but the server refuses the whole file when a code repeats ("Nothing was loaded"). `loadable` now gives 0 then.
- Fault 2: every spares error notice used `describeFailure` (a console helper), so people read "ApiError validation 422 The code ...". Now `refusalOf` shows the server's message, or "Could not reach the server" for a lost connection.
- Good: header row found below title rows; bad numbers, below zero, blank and totals rows refused with clear reasons; 1,250.500 read as 1250.5; Gujarati name kept; after summing the rows, 6 rows loaded and the DB matched.
- Noted, not changed: mapping the Unit column replaces the spare's unit (litre -> L, nos -> EA) without the preview showing it. SAP exports one row per storage location, so stores must sum rows by hand.
