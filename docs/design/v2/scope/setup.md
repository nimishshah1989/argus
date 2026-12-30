# Company setup (S70) — spec note

Reference: the Settings tab of Bhavin's Manpower Planner v0.9.0 (`bhavin/planner-read/Settings.png` in the project files). ADR 0135.

| Bhavin's Settings tab                 | Company setup                                                                                    |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| General: company name                 | Step 1, Company: opens the Company page (name, language, time zone, logo)                        |
| General: three shifts with timings    | Step 5, Shifts: template (code, name, starts, ends), any number of shifts                        |
| Roles and hierarchy                   | Step 7, Who sees what: opens the access page (its own thread)                                    |
| Sections (a section inside a cell)    | Steps 2 and 3, Segments and Groups: one template each                                            |
| Machines: "Import machine list…"      | Step 4, Machines and utilities: template, preview, load                                          |
| Data: download backup, restore, reset | Not here: the platform backs the database up; a load is corrected by loading a corrected file    |
| (not in his tool)                     | Step 6 People, step 8 PM plans, step 9 Floor words                                               |
| (not in his tool)                     | Download template; preview with row-by-row reasons; "already there" when the same file is loaded |

What the page shows, top to bottom:

1. One line: how many steps are done and which is next.
2. One card per step, numbered: its name, how many rows the plant holds (or "Not started"), one line of what it is, and its actions (Download template, Upload file, Open list).
3. Under the step whose file was chosen: the file name, four counts (New, Changes, Already there, Cannot load), the rows that cannot load first with the reason, then the rest, and Load / Choose another file.
4. A refused file shows the server's sentence as it is, with Download template beside it.

Not built in the first pull request, by ADR 0135: reading PDFs (second pull request), a Google Drive folder, spares, document numbers.

29 Dec 2026 (ADR 0345): the card's upload is now one shared panel, also shown on PM plans, PM setup and Machines. The PM plans template gains PM type and Hours. A PM checklist file exists, but its upload sits on PM setup, not on this page's checklist.

29 Dec 2026 (ADR 0342): column matching. A file whose headings are not the template's no longer refuses: the panel lists each of its columns with its first values and what Uptimo reads it as (proposed by plain rules, or as the person chose for that heading before on this computer), any reading can be changed or left out, and a column that must be filled has to be chosen. Then the usual row-by-row preview. A filled template skips this step. Not built: matching values to the plant's own lists ("Compresor" as Compressor), a remembered layout per plant on the server.

## Services step (29 Dec 2026; S82, ADR 0343)

| Item                                       | Source         | v2  | Where in v2                                                                                    |
| ------------------------------------------ | -------------- | --- | ---------------------------------------------------------------------------------------------- |
| Services template and upload               | Nimish, 29 Dec | new | Last step of company setup and on Settings > Services: machine code, kind, type, start, months |
| A row for a machine and type already there | ADR 0343       | new | Renews that line in place (counts as a change), so a yearly file does not double the lines     |

## Setup progress and the whole-company workbook (29 Dec 2026; S89, ADR 0360, 0361)

The page becomes S89: a ring with the company's % done, what blocks go-live, the workbook's two buttons, then one table of
what is done and what is left. Every S70 action is kept:

| S70 item                                            | v2 (S89)                                                                                                   |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| One line: how many steps are done and which is next | The ring (% of the must-have lists) and "Biggest gaps", with rows that need a fix                          |
| A card per step with its row count                  | A table row per list: bar, count against the company's own total, what is left, Open                       |
| Download template / Upload file per step            | "Load one list at a time" under the table: each list's Download template and Upload file, as before        |
| Read a PDF into a list (ADR 0136)                   | Same place, beside that list's upload when reading documents is on; the "Read from documents" card is kept |
| Open list                                           | The row's Open button                                                                                      |
| Upload preview (New, Changes, Already there, fix)   | Unchanged for one list; for the workbook, one table a tab with the same four counts, then Load             |
| Company and Who sees what                           | Links under the table                                                                                      |
| (new)                                               | Download the whole workbook; load a filled one (check first, then Load); a copy with Uptimo's note per row |
| (new)                                               | "Your company": how many machines and people, typed here or on the workbook's tab; lists marked not kept   |

Not built yet: the setup-only login (S90's second half, its own pull request).

## Setup sheet in the browser (29 Dec 2026; S90, ADR 0364)

New screen, no v1 page to replace. `/settings/setup?sheet=<list>`; S89 links to it ("Fill it in Uptimo, like Excel").

| S90 wireframe item                                       | Built                                                                                                              |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Top bar: % done, See progress                            | Yes: the % pill and "See progress"                                                                                 |
| Download as Excel / Load an Excel file in the top bar    | On S89, one click away through "See progress" (the workbook's buttons live there)                                  |
| A tab a list, in workbook order                          | Yes, every list the workbook has                                                                                   |
| Headings with must-fill marks, help line, example row    | Yes, from the list's own template; the example row says "Example, not saved"                                       |
| Rows typed, saved when the row is left                   | Yes; a draft keeps until complete, even across days                                                                |
| "Uptimo says" per row: saved, draft, the reason          | Yes, pinned at the right edge on a laptop                                                                          |
| Paste many rows from Excel                               | Yes (Ctrl+V in any cell; across and down from that cell)                                                           |
| Deleting a saved row asks, then switches the machine off | **Differs**: emptying a row only takes it off the sheet; nothing in Uptimo is removed (coordinator, 29 Dec 16:40Z) |
| Dropdown from another tab (Segment code)                 | Yes: the codes that list has in Uptimo, including ones just saved on its tab                                       |
| Setup-only login                                         | **Not built** here: its own pull request                                                                           |

## Setup-only login (29 Dec 2026; S90 second half, ADR 0365)

| S90 wireframe item                                 | Built                                                                                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| A "Setup only" role picked for a login             | Yes: "Let someone else fill it" on the progress page puts a chosen login on it (it is also on the Access page)                |
| Opens straight on the sheet                        | Yes: signs in to the Segments tab                                                                                             |
| Sees the sheet and the progress page, nothing else | Yes: its Settings menu lists Company setup alone; Open on a list goes to that list's tab; the server refuses every other page |
| Switched off on go-live day                        | On People and access, like any login (no timer)                                                                               |

## Company in use, and no 0% without totals (29 Dec 2026, S89 change, ADR 0361 rule 7)

| S89 item                | Built                                                                                                                                                                                                                                     |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ring with the overall % | Only when the company is new and gave both totals. A company in use shows "Live", what it holds, and its real gaps, each with an Open button. A new company without totals sees what it holds so far and the totals form as the next step |
| "Your company" row      | Hidden for a company in use; for a new company, points to the totals at the top until they are given                                                                                                                                      |
| Bars                    | Only beside a real figure: no empty grey track beside a count with no total, or beside an empty list                                                                                                                                      |
| Biggest gaps            | Never names a list that has rows but no total (199 machines is not a gap)                                                                                                                                                                 |
