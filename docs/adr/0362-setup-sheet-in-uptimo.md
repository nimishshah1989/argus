# 0362 — The setup sheet inside Uptimo

Date: 29 Dec 2026 · Thread "Set up a company from one Excel". Nimish (15:01Z) turned down Google Sheets and OneDrive: not every company has a Google or Microsoft account, and a company's setup data must stay on its own Uptimo server. He approved screen S90 (15:17Z): an Excel-like setup sheet inside Uptimo.

## Decision

1. **Where it lives.** `/settings/setup?sheet=<list>`, admin only, one tab for each list the workbook has (`SETUP_WORKBOOK_STEPS`), in the same order and with the same columns, help line and example row as the list's template. "See progress" goes back to S89, and S89 links to the sheet.
2. **No new table.** A tab is one `import_batch` per company and list, with source `setup-sheet:<list>`. It stays `pending` and is never finished. Each sheet row is an `import_row` at its own row number (`UNIQUE(batch_id, row_number)`): `pending` = draft, `imported` = saved, `error` = refused with the reason in `error`. The typed cells are kept in `payload.cells`. No migration is needed.
3. **Saving.** A row is sent when the cursor leaves it (paste sends every pasted row at once). If a must-fill cell is empty, the row stays a draft and says what to fill. Otherwise it is read as one template row (`readTable`) and goes through the list's own loader (`runRows`), the same path a file's row takes. It is then saved, or it shows the loader's reason. If the first column is a code (segments, machines, shifts and so on) and the same code is already on another row of the tab, the row is refused and names that row, so one row never saves over another.
4. **A saved person keeps no copy on the sheet.** A People row is saved with its cells emptied ("Saved. Change it on the People page."), so names and phone numbers live only in the people list. Other lists keep their cells, so the tab reads back as it was left.
5. **Emptying a row only takes it off the sheet.** What it saved stays in Uptimo. Switching a saved machine off from the sheet (in the wireframe) is not built, and needs Nimish's written yes before it is.
6. **One audit line a save** (`setup.sheet`, with the counts of saved, draft, refused and removed rows), on top of each loader's own audit lines.
7. **Routes:** `GET /api/v1/setup/sheet/:step` and `PUT /api/v1/setup/sheet/:step/rows` (at most 1,000 rows a save, 40 cells a row, 500 characters a cell). The API's route count goes from 360 to 362.

## Not built here

- The setup-only login (S90's second half): its own PR, with its own decision.
- Dropdowns that read another tab's codes. Choice columns offer their fixed choices while typing.
- Changing a saved row's code renames nothing: the loader matches on the code, so a new code is a new machine, the same as in a file.

## Consequences

- One path to save setup data, whether it comes from a file, the workbook or the sheet. A loader fix reaches all three.
- Drafts sit in `import_row` until they are complete or emptied. A tab holds at most a few hundred rows a company.
