# Handoff: PM report flow (ADR 0276), Bhaven PM8, PM12-PM17

Branch: local `pm-report-flow` in /home/claude/wt-pmb, from main after PR 1131. Pushes to `claude/project-thread-8xzjd2`
once PR 1133 (cell names) has merged (one branch per thread). Seed commit: ADR 0276.

## Steps

- (a) No auto job on a locked date's day (`pm.advance` onItsDay tells the people instead, counts `due`); start raises a
  ticket with provisional ref `PMD-<n>`; handover gives `PM-<n>`. Seed edits: pm-lifecycle*.test.ts `raised: 1`
  cases (lines ~427, checklist ~87, review ~225) and the reply-contract/openapi pins if routes change.
- (b) Report form: note per point, section comments, remarks, people from join/leave, stage draft/submitted;
  draft save route (partial PATCH, never closes).
- (c) Review remarks (maintenance head / works manager), handover (production + maintenance supervisor, time),
  PDF CE-MTN-F-10 with status line until handover.
- (d) Demo samples of a full PM (PM19); PM12 maintenance-side confirm.

## Status

- Step (a) built and committed locally: seed a81374155 (ADR 0276 + PM test edits), build 681d954a3. Server tests
  pass: pm-lifecycle*, pm-calendar, pm-generate, pm-checklist-close, m4b-write, demo-company and others (88+56+33).
  Web: `shownRef()` in apps/web/src/screens/v2/ticket-ref.ts hides `PMD-` on desk, ticket, PM dates, floor,
  machine, work flow. Numbering: tickets/repo/pm-number.ts, called in executeCommand on a PM close.
- Not yet: `/pm/reschedule` projection drag still raises a job (now `PMD-`); ADR rule 3 says it should make a date.
  Do it in step (b) or its own change.
- Bundle: /mnt/project-files/pm-workflow/pm-report-flow.bundle.

## Added 22 Dec evening: demo-test fixes (same PR)

- A move keeps the people on a PM date (ADR 0096 addendum). `pm/clashes.ts` marks a kept person `notFree` when they
  are on another confirmed or locked PM that day or away on the roster; PM dates list and page show "not free that
  day". Nobody is taken off by the system.
- A move stores the day it left as `target_on` (when empty); the calendar's due day reads `targetOn ?? plannedOn`.
- The PM date page's checklist and the close form share `screens/v2/pm-points.ts`: section headings, the form's
  words, readings with their unit ("Taper X (mm)").
- Not done: the server does not re-check people's roster when production agrees the new day; the mark is the warning.
