# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## This PR: Bhaven's review row 51 (Breakdown log document head, ADR 0217)

- `breakdown-log/doc.tsx` `useLogDoc()` wraps the review thread's `DocHead` (register `breakdowns`, defaults CE-MTN-F-04, "Breakdown History"). Shown at the top of the live log, the empty log too; plant head + admin edit in place.
- The log's Excel: row 1 `DOC. NO.` = the plant's number; the sheet is named by the title.
- The gallery's pure `BreakdownLogView` takes `doc` as optional and draws none (pictures unchanged).
- New e2e `apps/web/e2e/breakdown-log-doc.spec.ts` (admin sees head + Edit, technician reads only).
- Seed `plan/log-doc-head-seed` = ADR 0217 + scope row.

## Batches 7 and 10 (this thread), all merged and live

- Rows 67 (1025), 72/70 (1026), 54/55/69/71/58 (1028), 52/57 (1029), 56 (1030), 83/53 (1031), 51 (this PR).

## Open, for Nimish / Bhaven

- Work flow "sort by hours" (clashes with ADR 0110 §4); row 72 fault-code Specialization; old log's Delete, Import from PDF, Support requests tab; rows 77 and 80 wait for Bhaven.

## Next

- After this merges: the review thread's register 5d/5e goes next on main.
