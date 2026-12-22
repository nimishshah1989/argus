# 0227 — Add machine picks from a factory setup kept in Settings

Date: 22 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes of 22 Dec, rows 36 and 17.
Nimish (21 Dec): take the design calls ourselves, the best one and not the easiest, and tell Bhaven after.

## Context

Row 36: segment, category, location, cell and capacity should come from the factory setup in Settings, with a field
list per kind of machine (as the old platform's Add machine did). PR 1125 built the per-kind forms but took the
categories from the machines already in the register, because Settings had no category list, and showed no page for
the Location and Cell lists the server already kept. The register (segment) is already set up in Settings.

## Decision

- **Two new plant lists, no migration.** `machine_category` and `machine_capacity` join `LIST_NAMES` and live in
  `list_item` like every other list, so they get the same routes (six new: list, add, edit for each), audit and
  switch-off. A category's `tag` holds the **code of its register**, so one list serves every kind of machine.
- **Settings > Lists** gains four pages: Locations, Cells, Machine categories (each with its register) and DG capacities.
- **Add machine reads them.** A register's categories are the categories tagged with its code; until the plant has
  entered any for that register, the ones its machines already carry (so nothing a plant already uses disappears).
  Locations and cells as before (cells keep any cell a machine sits in). A DG set's capacity is picked from DG
  capacities; the number in the entry ("250 KVA" keeps 250) is what the machine stores.
- **Row 17 (Today with a year picked).** The figures, their drill-downs and rows already follow the year; the machines
  down now, the three top cards and the breakdown-free trend are about today. Today now says so under the years line
  whenever a year is picked, rather than changing what those live parts show.

## Consequences

- Route-count pins move 290 → 296 (reply contract, OpenAPI). The Settings lists menu gains four links (gallery order).
- A plant fills the category list once; until then nothing changes for it.
