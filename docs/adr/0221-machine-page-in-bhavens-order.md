# 0221 — The machine page in Bhaven's order, with its PM plan and registers

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), rows 39, 41–48.
Nimish asked for the whole review to be built (20 Dec) and said yes to plan/ seed branches and merging each green batch.

## Context

Bhaven wants a machine's page to read like the old tool's: no register menu above it (39), the nameplate first with a
way to send it to an OEM (41), one row of key figures with MTBF (42), the tasks block and the reliability fit off the
page (43, 46), the breakdown summary last (47, 48), and the old PM plan (44) and AMC / warranty / legal compliance (45)
on the page.

## Decision

- **Order.** Back, identity, Record a change; nameplate with Copy nameplate; key figures (age, floor area, connected and
  running load, BD hours, MTTR, MTBF, PM hours); PM planning; extended warranty, AMC and legal compliance; PM visits and
  critical spares; moves and completeness; people; chat; breakdown summary. No tab row on a machine page.
- **Copy nameplate** writes the facts as an HTML table (inline borders, no colour, no font size) and as tab-separated
  text, so a mail or a spreadsheet keeps two columns.
- **Parked, not deleted.** The tasks block and the reliability fit show again with `?park=tasks` / `?park=reliability`
  and are listed on Park for later.
- **PM plan and registers** are read from the PM dates (`GET /pm/occurrences?machineId=`) and the Settings registers
  (`GET /settings/registers`), in the old export's columns; target date = plan date + tolerance; tenure and validity in
  whole months from the stored days; "Machine shift" reads a date that came from a cell move. They are changed where
  they are kept (PM dates, Settings registers): each block links there. A login that cannot read the registers (head
  and admin only) sees the PM plan alone.

## Consequences

- No migration, no new route.
- Not ported: the old tool's warranty and cell-shift PM rules (it pushed a PM date when a machine was under warranty
  or had just moved). The PM workflow (ADR 0095) plans dates its own way; porting those rules is a separate change and
  is listed as not built in the coverage table.
