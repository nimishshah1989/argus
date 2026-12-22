# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-22 · **By:** project thread "Fix everything in Bhaven's review notes" · **Branch:** claude/project-thread-n6xplc

## This PR: Bhaven's 22 Dec review notes (rows 36, 17)

- Seed `plan/review-23dec-seed`: ADR 0227; route-count pins 290 → 296 (reply contract, OpenAPI); Settings lists menu
  order (gallery board-settings-order data + wide).
- Row 36: `LIST_NAMES` gains `machine_category` (tag = register code) and `machine_capacity`; no migration.
  Settings > Lists shows Locations, Cells, Machine categories (register picker), DG capacities. Add machine:
  categories from the list by register (falls back to the machines' own while a register has none), DG capacity
  as a pick (number kept from the label).
- Row 17: with `?years=` picked, Today prints which parts follow the year (figures, drill-downs, rows) and which are
  always today (down now, three cards, breakdown-free trend). Checked locally: years=2025 → 21 breakdowns, Dec 2025.
- Rows 35, 38, 53, 88 already shipped in PR 1125; row 19 closed per Bhaven.
- Tested: typecheck, eslint, prettier, vitest (web/shared/domain), server reply-contract/openapi/settings tests,
  gallery board-settings-order 6 pass, local screenshots (Machine categories page, Today 2025).
- Known gap (not changed): Today with no year picked reads data-from → today, labelled "This year (trends use every
  year)"; on a plant with no data-from that is every year. Fix needs ADR 0063 change + e2e label pin.

## Next

- Refresh `/mnt/project-files/bhaven-review/bhaven-review-status.xlsx` after this is live.
- Cosmos: someone fills Machine categories and DG capacities once in Settings (until then Add machine behaves as before).
