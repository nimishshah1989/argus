# 0398 — The Robot stays on the CNC list (superseded by ADR 0399)

Date: 30 Dec 2026 · Thread "Fix issues from Bhaven's video". Follows ADR 0397 point 4.

## Context

The cutover files the plant's Robot (BOXY, an autoloader) in a `Robot` segment of its own
(`seed/cutover-sheets.ts`). Bhavin's CNC Machine Master holds it as CNC with category Robot (130 rows = 129 CNC +
BOXY on the 14 Dec export), and the engine is written for that: registers, the machine-count tiles, the data
checklist, the expansion timeline and the energy heatmap read `segment === 'CNC'`, and the Robots register page lists
CNC machines of category Robot. With BOXY in its own segment it is in no register list, the Robots page shows 0, and
the CNC count is one short.

## Decision

The analytics loader reads a machine in the `Robot` segment as segment CNC, category Robot, still left out of
production data (`engine-machine.ts`). The database, Settings and the machine screens keep the plant's own segment.

## Effect (answer-key data, as of 11 Nov 2026)

Nine figures move, all toward the answer key: total machines 158 → 159, CNC machines 125 → 126, average BD hours per
machine 24.48 → 24.29 (÷ one more CNC machine), the CNC register's count, categories, connected load and shares, a
Robot line on the expansion timeline, energy heatmap cell 1 (7 → 8 machines), BOXY's own page. BD %, availability,
downtime, MTTR, MTBF, A1–A4, uptime and Fix Finder do not move. On Cosmos the counts are 129 → 130. Held for Nimish.
