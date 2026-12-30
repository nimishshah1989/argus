# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-30 · **By:** project thread "Check every button and link" · **Branch:** claude/project-thread-c09ow4

## This PR: page titles match the tab or menu words that open them

- Nimish 30 Dec 16:33Z said yes to renaming titles (not buttons) where the words differ.
- Analytics: `screens/analytics/shell/tab-title.ts` gives EntityShell the drawn tab's words when the page's own
  title does not already hold them. So "Monthly report" stays, and one machine's page keeps its code. Today and
  Spares draw no tab row, so Dashboard and Spares keep their titles.
- Changed: Category analysis, Cell analysis, Age analysis, OEM analytics, Shift KPIs, Problems, Cell moves,
  Planned work (was Category and cell x2, Age, OEM, Shift-calendar KPIs, Problem Analysis, Cell change log, PM calendar).
- Settings headings now match their tab: Name, logo and time zone; Figures and targets; Areas and groups; PMs per
  machine type; The plant's own words; Learned words to approve. App feedback is now App problem or idea.
- Kept on purpose: the Breakdown explorer opens on MTTR and MTBF, the item its second row marks, so that title stays.
- Seed: plan/page-titles-seed (e2e/gallery pins + tab-title.test.ts).

## Blocked

- None.

## Next

- Nightly link check (tools/readiness/stack.sh step 3b) keeps watching for wrong destinations.
