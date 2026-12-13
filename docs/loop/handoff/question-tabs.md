# Handoff: ADR 0078, one tab row per question page

Branch `claude/question-tabs-1797170000`. Plan seed: `plan/question-tabs-seed` (1842608d), merged into the build branch.

## Done

- `shell-data.ts`: SECTIONS in ADR 0078's order and tab names. What needs me now: Inbox, Nudges, Owners. Why machines
  stop: Breakdown explorer (`also` makes it the tab of a1-bd-pm, a2-category-cell and shift-kpis too), Problems,
  Why-Why, Fix Finder, Breakdown log. Which machines hurt: Machines, Age, OEM, Risk next, Compare, Footprint, Energy,
  Cell moves. Is the team coping: Manpower, Planned work. How the month went: Monthly, Annual, Money, Forecast. The
  "Team load" tab into Today is gone. A tab named otherwise than its page keeps the page's name as `aka`, so the
  search still finds "PM calendar", "Money Matters", "Action Center" and the rest; a group screen's search hint is the
  question `place()` puts it under.
- `section-tabs.tsx`: `QuestionTabs` replaces `SectionTabs`, `ScreenTabs` and `TodayTabs`: one generic row from
  `place(sectionsFor(role), pathname, search)`, none when the question has fewer than two tabs or the page is not
  placed. `LiveFrame` passes the entry's route (`routeOf`); the Action Center passes its own path. The Data checklist
  (header pill) draws no row.
- LiveEntry sections: Bottleneck → machines, Forecast Lab stays reports, PM calendar → people, Money → reports.
- New en/gu labels in `analytics-shell.*.ts`.
- Seed: old row assertions in unit and e2e specs now assert ADR 0078's rows; new `question-tabs.test.ts`; coverage
  rows in `docs/design/v2/scope/{menu,action-center,pm-calendar}.md`.

## Blocked

Nothing.

## Next

- ADR 0078 decision 6 (insights on question pages) is ADR 0077's work, not here.
- `analytics.breakdowns.nav` and `analytics.machines.nav` are now unused by the app (a catalogue test still names them).

## Unverified

- Browser e2e specs (non-gallery) changed on the seed were typechecked and linted, not run (CI only).
