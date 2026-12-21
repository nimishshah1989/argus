# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: Bhaven's review row 81 (Settings under five headings; ADR 0224)

- `settings/pages.ts` gives each page a `group` (`PLANT_GROUPS`); `settings/View.tsx` draws the menu by group (wide and phone), Severity and SLA under Maintenance; Desk group, "Back to desk" and Desk-as-current removed.
- Seed `plan/review-b81-seed`: ADR 0224, gallery order lock (board-settings-shell.ts, -order-data.ts), settings-plant.spec.ts desk test.
- Layout card is open for Nimish (grouped menu recommended and built; tiles or tabs would change only View.tsx).

## Bhaven's review, where it stands

- Merged: batches 1-4, register 5a-5e, machine page (1035), explorer rows 59-66 (1037). Desk thread: batches 7, 10; owns rows 69 and 72.
- On hold: 11, 27, 28, 30, 49, 68, 77. Waiting on Bhaven: 19, 77, 80. Row 66 column check waits on the 20 Dec export.
- Status sheet: /mnt/project-files/bhaven-review/bhaven-review-status.xlsx (built by a script in the thread; refresh once 18, 81, 85, 69, 72 are live).

## Next

- Row 18 Today drill-downs (spec /mnt/project-files/bhaven-review/today-drilldowns-spec.md).
- Local: gallery "each page opens the tickets behind it" (analytics-breakdown-pages.spec.ts:237) fails locally on untouched main too.
