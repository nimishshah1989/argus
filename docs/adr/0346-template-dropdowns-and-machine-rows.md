# 0346 — A downloaded template carries the plant's own lists as dropdowns, and PM plans lists every machine

Date: 29 Dec 2026 · Thread "Add easy uploads to every list", part 3 of S83 (approved by Nimish, 29 Dec 05:55Z). Nimish asked that setup values such as machine types be dropdowns in the templates and that only certain columns be editable. Extends ADR 0135 and ADR 0345.

## Decision

1. **The template is made for the plant that downloads it.** Every column with fixed choices, and every column named in `SETUP_LISTS` (`packages/shared/src/setup-lists.ts`), gets a dropdown in the downloaded .xlsx: segments, groups, machines, machine types, shifts and PM types as the plant has saved them (switched-off entries left out). The lists sit on a hidden last sheet, "Argus lists", so the upload still reads the first sheet alone.
2. **A dropdown guides and never refuses.** It warns on a typed value that is not in the list but lets it stand; the upload's own check still says what does not fit (a new machine type is allowed, an unknown segment is not).
3. **PM plans comes with one row per machine** (`SETUP_PER_MACHINE`): machine code filled and locked, machine type filled. The headings are locked too. Rows can still be added, removed and sorted; the sheet has no password, because it guards against slips, not people.
4. **A machine row left as it came is skipped**, but only in a file that still has the "Argus lists" sheet. In any other file, a row with only a machine code still says what it lacks, as before.

## Consequences

- The writer is `apps/server/src/modules/imports/setup/template-file.ts` (its own styles, protection and validations); `workbookBytes` stays the plain writer for every other export.
- A sheet's protection can be removed in Excel without a password; the upload's checks do not rely on it.
- Column matching for a company's own file (S83 part 4) is another thread and does not depend on this.
