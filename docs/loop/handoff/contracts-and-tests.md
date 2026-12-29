# Handoff: Contracts and tests in Analytics (S82b, ADR 0344)

## Done

- `GET /api/v1/services/expiry` (plant module, `canAnalytics`): machines not scrapped + every register line with type (from `service_type` or the old note, redacted), form, vendor, end or due day, not renewing, remind days.
- Machines register gets "Contracts and tests" beside the registers (`?show=services`, live only; the gallery keeps 6 registers): answer line, four tiles, 12-month stacked chart, every line soonest first with All / Expired / Inside the reminder, Excel. A row opens the machine page with `?service=<line>` (the card opens the line for whoever may keep services).
- Tiles and chart open nothing (the register's destinations map is switched off on this view).
- Legal nudge title prints a form typed "Form 13" / "Form No 11" once.
- Checked locally on the demo as admin, head, plant head, supervisor (all see it), technician (refused).

## Not built

- Contract value or cost (not stored).
- Scrolling the machine page to the opened line (the Action Center's Renew has the same gap).

## Blocked

- Nothing.
