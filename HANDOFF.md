# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-21 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## This PR: Bhaven's review rows 69 and 72, Nimish's yes 21 Dec (ADR 0218)

- Row 69: Work flow "Sort: Name / Hours logged" on the Who was engaged panel (`work-flow/sort.ts`); orders the grid and Workload; Name default. Lifts ADR 0110 §4 for this choice only.
- Row 72: A4 engine adds `Specialization — By Fault Code` (old `codeMatrix`), LAST in the page's tables so card indexes hold; Manpower draws it behind the Specialization toggle (`manpower/View.tsx`).
- Seed `plan/a4-code-workflow-sort-seed`: ADR 0218, scope rows, key tests set the code table aside and derive it from the workbook; many-years hand table.
- New tests: `work-flow/sort.test.ts`, `sort-view.test.ts`, e2e `manpower-by-code.spec.ts`.

## Desk thread, Bhaven's batches 7 and 10

- All rows merged and live: 67, 72/70, 54/55/69/71/58, 52/57, 56, 83/53, 51 (PRs 1025-1033); CI fix 1036. Rows 69 and 72's open halves: this PR.

## Open

- Old log's Delete, Import from PDF, Support requests tab (Nimish); rows 77 and 80 wait for Bhaven; 20 Dec export due 21 Dec.

## Next

- Main is free (review thread done for the night).
