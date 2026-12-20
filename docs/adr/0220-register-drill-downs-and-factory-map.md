# 0220 — Register drill-downs and the factory map

Date: 20 Dec 2026 · Thread "Fix everything in Bhaven's review notes". Bhaven's review notes (19 Dec), rows 31 and 38.
Nimish asked for the whole review to be built (20 Dec) and said yes to plan/ seed branches and merging each green batch.

## Context

Row 31: on the old platform a controller brand opened a table of its machines by series and control unit, and a make
opened its models; Bhaven wants every controller, make and category row of the register's analytics to open such a
page, "same table and columns as the old software". Row 38 (new): a factory map, company → locations → cells →
machines, from each machine's Location and Cell, with show and hide per register and an Excel download in hierarchy
form; "how to build it is left to the developer".

## Decision

- **Drill-downs.** The first cell of the controller, make and by-category tables is a button that puts `split` and
  `key` in the register's address; the drill-down opens as a full page (ADR 0170) over the register and Back returns
  to it as it was (ADR 0206). A brand, make or category is read with the same rules the register's own split cards use
  (`@uptimo/domain/machine-splits`, now exported), from the machines the register page lists (the registers figure's
  drill rows). Tables, after the old tool's `drillCtrl` and `drillMake`: by series (or model, or make) with machines,
  average age, control units or controllers, breakdowns and BD hours; control unit part numbers; every machine with the
  controller and model as entered. Each table has its Excel download. Breakdowns come from the `machine-page` figure.
- **Factory map.** A view of the register (`/analytics/machines?show=map`) with its own tab, "Factory map", after Cell
  moves. Locations open by default and cells closed, so 160+ machines stay readable; "Open every cell" opens all. The
  register toggles remember the reader's choice when they come Back. A missing Location or Cell is shown as "—", never
  guessed. The download writes the tree as shown: company, location, cell, machine and the register fields.
- **Tab row.** The tab row now reads the address's own query after the page's, so a view inside a page (the map) can
  have its own tab. A tab still matches only when every part of its query is in the address.

## Consequences

- No migration, no new route: both read the figures and drill reads the register already makes.
- A plant whose machines have no Location or Cell sees one "—" branch until those fields are filled (Plant settings or
  Add machine).
- Checked on a local demo build: Fanuc, a make and a category open their pages and Back returns; the map's tab is
  marked, the toggles hide CNC, and the download holds the rows shown.
