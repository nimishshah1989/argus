# 0208 — The register's document number and title, and its Excel as the old export

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), rows 24 and 34.
Nimish asked for the whole review to be built (20 Dec) and said yes to plan/ seed branches and merging each green batch.

## Context

Row 24: the Machines register needs two editable fields, Document number and Document title, shown prominently at the
top, saved per company, and used on every print and export. Row 34: the register's Excel must be the old platform's
machine sheets (CNC Machine Master, Conventional Machines, Process Machines, DG Sets, Utilities) with every column and
all the data, each headed company, LIST OF MACHINERY & UTILITIES, DOC. NO.- number, list title.

The plant already keeps a form header per register in the setting `audit.forms` (form no., revision, prepared by ...,
the audit pack's). The server already writes those five sheets, with the answer key's headers, inside the whole-data
workbook (`/api/v1/reports/workbook.xlsx`).

## Decision

- `audit.forms` gains an optional `title` per register. The number and title live there, so the audit pack, the
  register page and its downloads read one value. The audit pack prints the plant's title over its own where set.
- `/api/v1/config` carries `docHeads` (number and title by register, only those set; absent when none). Every login
  reads config, so any page can show its document head without a new route. The rest of `audit.forms` (names of who
  prepared and approved) stays behind the settings permission.
- `GET /api/v1/reports/workbook.xlsx?part=machines` sends only the five register sheets, each headed company, the
  document title (default LIST OF MACHINERY & UTILITIES), `DOC. NO.- <number>` (default CE-MTN-F-01), list title,
  columns, machines. Same permission as the workbook. No new route, so the route count stays.
- The register page opens with the title and "Document no." in the page's action slot, with the Excel download
  beside them; the plant head and the admin (capability `settings.lists`) edit both in place. Each table's own
  download carries the same number.
- The Breakdown log (row 51, the Desk thread) can reuse `DocHead` with register `breakdowns`.

## Consequences

- Checked against the 14 Dec export from the old platform: the five sheets' names, the four header lines and every
  column row match. Data rows depend on the plant's imported machines.
- A blank field falls back to the default, so clearing a field cannot leave a page without a number.
