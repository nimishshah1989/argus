# 0360 — The whole company in one workbook

Date: 29 Dec 2026 · Thread "Set up a company from one Excel". Nimish (29 Dec 14:56Z): a new client is about to be onboarded by someone who is not technical. Setting up should not mean visiting each Settings page and downloading and uploading one template after another. The person should fill in one set of well-explained templates, the system should keep reading them, and a "profile complete" table should show what is done and what is left. Nimish (15:01Z): not every company has a Gmail or Microsoft account, and a company's setup data must stay on that company's own server.

## Decision

1. **One workbook, one tab per setup list.** `GET /api/v1/setup/workbook` downloads `uptimo-setup-workbook.xlsx`. It has a "Start here" tab, a "Your company" tab, one tab per list in the order a company fills them in (`SETUP_STEPS`, then any other template step), and a "Column guide" tab. Each list tab is that list's own template (`SETUP_TEMPLATES`), so the columns, the checks and the loader stay one thing.
2. **Every list tab has the same layout.** Row 1 holds the headings; orange headings must be filled. Row 2 says what to write in each column, and row 3 is an example from `SETUP_SAMPLES`. Data starts at row 4. The last column, "Uptimo says", belongs to Uptimo. The reader empties the help row, the example row and that column before reading, but never removes them, so the row numbers Uptimo reports match the ones the person sees in Excel.
3. **Dropdowns point at the other tabs.** A segment code typed on Segments is offered on Machines straight away, before anything is loaded. A fixed choice (Criticality, Team) is a dropdown too. A value that isn't in the list gets a warning but is never refused; the loader's own check still says what doesn't fit.
4. **One load, every tab, in order, in one transaction.** `POST /setup/workbook/check` runs the load and rolls it back. `POST /setup/workbook/load` runs the same load and keeps it. So what a check says is what a load does. Every row goes through its list's own `runRows`, which means the same create and edit as the settings screens, the same refusals and the same audit line. A row that can't be saved is skipped with its reason, and the rows around it are saved. Each loaded tab is kept as an applied upload of its list (`setup:<step>`, stats `workbook: true`), so history and "last loaded" read the same as for a single file.
5. **Loading the same file again is safe.** A row already in Uptimo with the same values is "same" and writes nothing. An empty cell never erases a saved value. Deleting a row in the file never deletes anything in Uptimo.
6. **The "Your company" tab** asks how many machines and how many people the company has, and whether it keeps the good-to-have lists. The answers are stored as the setting `setup.targets` and filled back in on the next download.
7. **No outside account.** Google Sheets and Microsoft 365 were rejected: not every company has either account, and the data has to stay on the company's own server. The browser setup sheet that follows (ADR 0362, to come) keeps the same tabs and the same loader.

## Consequences

- People rows go through the same erasure-key check as the People upload. Without the key, the load answers 503 and says why.
- `POST /setup/workbook/checked-copy` runs the check and answers with the person's workbook rebuilt, with Uptimo's word on every row in "Uptimo says" ("✓ Already in Uptimo", "Will be added", "⚠ Segment CNCX is not on the Segments tab") and any tab that couldn't be read named at the top of "Start here". The copy loads again as it is, because the status column is never read as data. The person fixes problems where they type, without opening Uptimo's screens.
- Four new routes. The reply-contract count goes from 355 to 359 (360 with ADR 0361's progress route).
- Not built yet: the browser sheet and a setup-only login.
