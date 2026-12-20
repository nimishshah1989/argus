# 0217 — The Breakdown log as a controlled document: its number and title at the top

Date: 20 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review" (batch 7). Bhaven's review notes (19 Dec), row 51.

## Context

Row 51: the Breakdown log is an ISO document too. Like the Machines register (row 24, ADR 0208) it needs an editable
document number and title shown clearly at the top, used on its print and Excel. The old export's sheet was
"Breakdown History", headed `DOC. NO.- CE-MTN-F-04`.

ADR 0208 keeps each register's number and title in the setting `audit.forms` (`breakdowns` is already a register
there, `DOC_REF.breakdowns` = CE-MTN-F-04) and built the reusable `DocHead` for exactly this.

## Decision

- The log page opens with `<DocHead register="breakdowns">`: the title (default "Breakdown History") and "Document
  no." (default CE-MTN-F-04). The plant head and the admin (`settings.lists`) edit both in place, as on the register;
  everyone else reads them. No new route, setting or migration.
- The head stands on an empty log as well, so a new plant sees and sets it before its first breakdown.
- The log's Excel carries both: row 1 `DOC. NO. <number>` (as before, now the plant's number), and the sheet is named
  by the title (the old export's "Breakdown History" sheet; Excel cuts names at 31 characters).
- The gallery's pure view takes the head as an optional prop and draws none, so the gallery pictures are unchanged.

## Not built here

- The log has no print view of its own today (the browser's print prints the page, head included). The audit pack
  already prints this register's form header from the same setting.
