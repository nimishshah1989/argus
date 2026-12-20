# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review — this PR: rows 52 and 57 (Breakdown log)

- Row 52 (ADR 0213): three cards (Total breakdowns, Total downtime, Breakdown hours with no downtime) replace the four pulse tiles (`pulse-cards.ts` `totalTiles`; `pulseTiles` kept for Park). The engine sends `extra.rows[].recordedHours` and `noDt` (`domain/analytics/breakdown-log.ts`).
- Row 57 (ADR 0213): "Machine category" choice (`breakdown-log/GroupChoice.tsx`), CNC or one other group, never mixed. Engine `extra.other` (only when any): live breakdowns on machines outside the production log, grouped by segment (a CNC machine left out of production data by its category), numbered per group. Web `live.ts` `logOf`, `otherGroups`; `LogQuery.group`.
- Seed `plan/log-cards-category-seed`: ADR 0213, scope rows, many-years-cut hand values, references (extra.other.rowTicketIds), engine-equal compares rows/codes.
- Done before: PR 1028 (rows 54, 55 ticket half, 69, 71, 58), PR 1026, PR 1025.

## Still open (this thread)

- Row 56 Edit form: needs a server edit of the report (none exists; `breakdown_report_person` cannot be deleted, so changing Done by needs a design). Reuse `breakdown-add/Form.tsx`.
- Rows 51 (document header, reuse the register's from row 24), 53 (table as old), 83 photos. Bhavin's "Other BD" history is not imported.
- Desk rows 77 and 80 wait for Bhaven (proposal https://claude.ai/artifact/1CQq17BPToyxdqEawQsC2r).
