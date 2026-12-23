# Handoff: factory map in machine type colours (Nimish, 23 Dec)

## Done

- `show=map` on the Machines register redrawn: each location a block (counts, open breakdowns, kind mix bar), its
  cells blocks inside it (cell chip opens the cell page, count, mix bar), every machine a tile in its kind's colour
  and icon (ADR 0150 `machineKind`, same as every chip), sorted by kind inside a cell.
- The key is the filter: kinds grouped under their register, each with its count, toggled one by one (kept per user).
- A machine with a breakdown open and not running again (Live board's `statusOf` on `GET /state`'s open tickets) is
  ringed in the loss colour with an alert glyph; its kind colour stays. A button shows only those machines.
- Machines with no location or cell are grouped under "No location recorded" / "No cell recorded" (dashed).
- Download Excel unchanged; it follows the type filter. Sub-line says it groups by recorded Location and Cell and is
  not a floor plan.
- New catalogue `factory-map.en.ts` (Gujarati blank, falls back to English).

## Not done / next

- Checked in a gallery harness with demo-shaped (36) and Cosmos-sized (198) made-up machines, desktop and phone
  (pictures in project files `factory-map/`). Not checked against the live demo database or Cosmos's real cells.
- No e2e spec for the map yet.
