# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: Bhaven's review rows 39, 41-48, 84 (machine page in his order, records, documents; ADRs 0221, 0222)

- Order (row 41): nameplate, Copy nameplate (row 42, rich table for email), key figures (row 43: age, area, loads, BD hours, MTTR, MTBF, PM hours), PM planning, AMC/warranty, legal compliance, documents, critical spares, breakdown summary last (row 48). Tasks and reliability fit moved to Park (`?park=`).
- Rows 44, 45: PM plan table (CE-MTN-F-02) and AMC/warranty + legal tables (`machine/upkeep-records.ts`), each with Excel.
- Row 84: documents on a machine (migration 0105 adds `file.machine_id`, `file.removed_at`; 4 routes in plant module; remove keeps the row and bytes).
- Seed `plan/review-b6-seed`: ADRs, migration, machine-files server test, reply-contract pin 288, e2e reads.

## Bhaven's review, where it stands

- Merged: batches 1-4, register 5a/5b/5c (PR 1032), 5d/5e (PR 1034). Desk thread: batches 7, 10 merged.
- Built locally, next PR: Breakdown explorer second row (rows 59-65, ADR 0223).
- On hold: 11, 27, 28, 30, 49, 68, 77. Proposals owed: 19, 80, 81. Row 66 (Excel exports vs the old tool) not started.

## Next

- After this merges: the Breakdown explorer PR.
