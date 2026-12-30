# 0399 — The Robot stays under Robot

Date: 30 Dec 2026 · Thread "Fix issues from Bhaven's video". Supersedes ADR 0398.

## Context

ADR 0398 read the plant's `Robot` segment as CNC, as Bhavin's CNC master holds BOXY, and merged (PR 1336). Nimish
corrected it the same morning: "Boxy will be in robot, not CNC". The problem 0398 set out to fix is still real: with
BOXY in its own segment, the Robots register page lists CNC machines of category Robot only, so it showed 0 and BOXY
was in no register list.

## Decision

1. Undo 0398: the analytics loader keeps the plant's segment as it is (`Robot` stays `Robot`).
2. The Robots register page lists every machine in the `Robot` segment, and any CNC machine of category Robot (the
   old export's way). The register's machine list carries them too.
3. A robot stays out of the CNC count and every CNC figure (129 CNC machines on Cosmos).

## Effect

Against the state before PR 1336: the Robots register page shows BOXY (0 → 1); no other figure moves. Against PR
1336: the CNC figures return to what they were (Cosmos 130 → 129 CNC machines).
