# 0342 — A company's own file is read after the person confirms what each column is

Date: 29 Dec 2026 · Thread "Match columns from plant's own files". Wireframe S83 (approved by Nimish 29 Dec 05:55Z, "column matching" included); part 4 of ADR 0345's order. Extends ADR 0135 (setup from templates) and 0345 (one upload panel).

## Decision

1. **Plain rules, no AI.** Which template column a heading is comes from fixed rules in `packages/shared/src/setup-columns.ts`: the template's own heading, then a list of names plants use ("M/c No.", "Category", "PM Freq", "Designation"), with shop-floor short forms spelled out. Each template column goes to one file column, best-named first. A column that only counts the rows ("Sr. No.", or values 1, 2, 3 …) is left out. A plan or due date is never proposed as "Last done on": they mean different things.
2. **The browser reads the top of the file.** Headings and the first three values are read in the browser (CSV with the server's own parser, now in `@uptimo/shared/csv-grid`; Excel with `read-excel-file/browser`, loaded only then). A filled template skips the step. A file the browser cannot read goes up as before and the server says why.
3. **The person decides.** Each column shows its first values and a "reads as" choice, "Leave out" included. Check stays off until every column that must be filled is chosen. The choice goes to the existing preview route as the header `x-setup-columns` (one template key per file column, `-` for left out); no new route, no new table. The server refuses a key it does not know, a reading given twice, or a required column nobody chose. Left-out columns are not read at all.
4. **Then the usual preview.** Nothing about loading changes: the same row-by-row preview, the same Load.
5. **How often in words.** "Every (days)" also reads the words plants write: Monthly 30, Q 90, H / Half-yearly 180, Yearly 365, "Every 2 weeks" 14. Dates may have a two-digit year (06/01/27).
6. **Remembered on this computer.** The confirmed layout is kept in the browser per plant address and list, and proposed first next time.

## Consequences

- Another computer, or a cleared browser, proposes by the rules again. Keeping layouts per plant on the server needs a table; not done.
- Values are not matched to the plant's lists ("Compresor" for Compressor): such a row shows in the preview as one that cannot load, with its reason.
- The web bundle gains `read-excel-file` (browser build) as a separate chunk loaded only on an Excel upload.
