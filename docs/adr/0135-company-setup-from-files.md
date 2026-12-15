# 0135 — A company is set up from files: one checklist, one template per step, a preview that is the load undone

Date: 14 Dec 2026 · Decided by: Nimish (project chat, 14 Dec 17:19Z and 17:22Z: "one important task would be like a complete setup … most of it should have like templates that can be uploaded easily"; "till the time we don't have any sophisticated integrations, setup should at least be made possible through Excel uploads like CSV proper template uploads, or … read … PDFs, machines, documents that it can study and then extract information").

## Context

- Until now a plant reached Argus through `seed:cosmos`, `seed:pm-plans` and hand-run loaders: files outside the repository, run by one of us. A second company could not be brought on without an engineer.
- The settings screens already create and edit every row a plant needs (machines, segments, groups, shifts, people, PM plans, the glossary), one row at a time, each with its rules and its audit line.
- `import_batch` and `import_row` already record what a load did, row by row.
- The reference is the Settings tab of Bhavin's Manpower Planner (a card per thing, "Import machine list…" on the Machines card).

## Decision

1. **One page, `/settings/setup`, is the checklist** (screen S70). Its steps, in the order they depend on each other: Company, Segments, Groups, Machines and utilities, Shifts, People, Who sees what, PM plans, Floor words. A step shows how many rows the plant holds and when a file was last loaded. Company and Who sees what are links to their own pages.
2. **One definition per template** (`packages/shared/src/setup.ts`): the same list of columns is the file a person downloads, the headings the server accepts and the columns the preview shows. The template is an empty `.xlsx` (headings, and a "How to fill" sheet); it never carries sample rows, so a sample can never be loaded by mistake.
3. **Excel and CSV are both read.** `.xlsx` is read with `read-excel-file` (MIT), the one new dependency: reading other people's workbooks (shared strings, dates stored as day counts, times as fractions) is where a hand-written reader goes wrong; writing stays our own `workbookBytes`.
4. **A file that is not the template is refused whole**, in words: which column does not belong, which columns the template has, and to download it again. A file that would be half-read is refused the same way: a value under no heading, a CSV quote mark that does not close its cell, a CSV that is not UTF-8. A wrong row is refused alone, with its row number and the reason; the other rows load.
5. **The preview is the load, rolled back.** The server runs the whole file inside a transaction, reads what happened to each row (new, changed, already there, cannot load), and rolls it back. Applying runs the same code and commits, so the two follow the same rules. If the plant changed between the check and the load, the load reads the plant as it is then, and the counts it returns are what was saved.
6. **Every row goes through the settings write path** (`settingsWriter` in plant, `createPerson` / `patchPerson` in people): the same schema, the same rules, the same audit line as a row typed into the form. The loader holds no SQL of its own for the plant's tables.
7. **A row is found by what names it** (machine code, segment code, group code inside its segment, shift code, a person's name, a machine's active PM plan, a glossary word), so loading a file twice changes nothing and a corrected file changes only what differs. An empty cell never erases a saved value. A machine's criticality is not changed by a file once the machine exists, because that change also updates open tickets.
8. **Admin only.** Setup creates people, which is the admin's cell (DOMAIN §3).
9. **No new table.** One upload is one `import_batch` (`source = 'setup:<step>'`, `pending` until loaded) and its `import_row`s. A newer upload of the same step replaces an unloaded one (uploads of one step run one at a time), and the nightly `import.purge` closes one left unloaded for a week. Once loaded, replaced or closed, the rows keep their number, result and reason and drop what they said: a people file is personal data, and the plant's own tables hold it from then on. The reason kept on a people row names nobody.
10. **Documents come through the same preview.** A PDF (machine list, manual, PM schedule) is read by the existing `modules/ai` provider into rows of the same templates, each value with the page it came from; a person presses Load, exactly as for a file. It is offered only where the plant has an AI key. A Google Drive folder is the same flow with another way in, and is built after uploads: the repository has no connector pattern to reuse today.

## Not decided here

- **Spares.** The `spare` table exists (migration 0017), but nothing on `main` writes to it yet. The spares step is added when the spares module publishes its create and update, so the loader keeps to point 6.
- **Document numbers per company.** `DOC_REF` (CE-MTN-F-01 …) is a constant in `packages/shared`; making it a company setting touches every Excel download and belongs with the machine-list work.
- **Sign-ins.** A password never travels in a spreadsheet: logins stay on the Logins page.
- **PM dates, rosters, breakdown history.** Their loaders belong to the PM, manpower and cutover threads, which should add a step to `SETUP_TEMPLATES` rather than a second upload path.

## Consequences

- A new company is brought on by its own admin, from seven files, with no engineer and no script.
- Adding a step is one entry in `SETUP_TEMPLATES` and one runner in `imports/setup/steps.ts`.
- `imports` may now call `people` (`manifest.ts`); the graph stays acyclic.
- The S70 wireframe (`design/wireframes/S70-company-setup.html`) is drawn after the Settings tab of Bhavin's tool. Its approval is not recorded in `design/approved.json` by this change; that entry is Nimish's to make.
