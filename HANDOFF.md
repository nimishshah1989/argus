# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review, Team rows — this PR (1026): rows 72 and 70

- Manpower (`screens/v2/manpower/View.tsx` `OldPage`): the old a4 page open under the verdict (region "Manpower efficiency"); Fix first and the switch chart below. No "All the numbers" fold on this page.
- A person's work flow: `screens/v2/work-flow/person.ts` (`focusOn`, `personParam`, `personFlowHref`), `person-head.tsx`; Work flow reads `?person=<id>` and shows only that person's grid row, day and fixes row.
- Person drawer (`ui/v2/domain/person-detail.tsx`) shows "Their work flow" when `flowHref` is set; the live entity adapter sets it from the person id.
- Seed `plan/team-manpower-seed`: ADR 0204, scope rows (manpower, work-flow), the manpower gallery/e2e/unit tests no longer open a fold.
- Done before: row 67 General shift (PR 1025, ADR 0203).

## Still open (this thread)

- Specialization "By Fault Code" (needs the a4 answer key changed), PM cell hover list, row 70 per-ticket view (parked).
- Rows 69/71: Work flow already sits under Team (PR 977); compare its sections with the old page next.
- Then batch 7 (rows 51–58, 83). Desk rows 77 and 80 wait for Bhaven.
