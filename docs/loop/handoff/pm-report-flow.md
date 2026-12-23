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

## Status (23 Dec, 01:30Z)

- (a) PR 1140 and (b)+(c) PR 1153 merged (f815549, 23 Dec ~01:25Z, Nimish approved).
- PR 1163: machine page PM planning (PM27, row 44), compliance tiles (PM4), load hover (PM5), PDF per done PM
  (PM24), demo PM sample with sign-offs (PM19). Frequency saves the machine's own pm_plan (PUT/POST
  /settings/pm-plans); next dates are web-side (machine/pm-frequency.ts).
- Next: PM calendar coloured by stage (Nimish 23 Dec 01:18Z), yearly calendar Excel (PM25/26), PM types (PM30/31),
  day view (PM32), floor Upcoming PM (PM11), ISO number (PM1), analytics (PM20/21). PM18/PM22/PM29 wait on Bhaven.

## 23 Dec, PR 1166 (check of 1163)

Done: the nine faults from the bug thread's check, except two calendar counts (tile vs sub, sentence vs tile rounding)
that did not reproduce on a fresh demo; both come from one model, and the stale PM dates read is gone. Next: the bug
thread re-checks; then the yearly PM Excel (PM25/26) and the remaining PM rows.

## 23 Dec, PM job opens on its checklist

- Nimish saw the checklist as text on the demo. Fix: ticket/pm-open.ts `opensOnChecklist` + Page.tsx auto-opens the
  close flow once per visit for a working PM job the actor may close; start label `pm.action.startChecklist`; PM dates
  start navigates to `/desk/<job>`; in-progress date shows "Fill in the checklist"; points fold (`Checklist folded`).
- Seeds: e2e pm-plans.spec.ts (start opens the form), scope ticket.md + pm-dates.md, ADR 0276 addendum.
- Parked on local branch pm-rows (stash): closed PM jobs with no date show as done on the calendar and count in
  breakdowns after PM (tickets `pmTicketsClosedBetween`).

## 23 Dec, Desk PM tab (ADR 0313) and closed PM jobs as done PMs

- Nimish approved the PM tab on his card ("Approve, PM jobs only here"). `/desk/pm` = screens/v2/desk/pm-tab
  (model.ts `pmTabOf`, Page.tsx). Mine list and badge leave PM jobs out (team-adapter, tab-bar).
- Calendar and figures read closed PM jobs with no date (tickets `pmTicketsClosedBetween`); test
  pm-calendar-closed-jobs.test.ts. Server `POST /pm/occurrences` still takes Sundays (existing tests add any day).
- Next: machine page "Start the job now", PM dates words/dates, then PM1, PM25/26.
- Same PR: PM dates stage words now match the calendar ("Waiting for approval"); compliance tiles read
  "1 Jan to 23 Dec 2026". Machine page "Start the job now" is built on local branch machine-start (next PR: needs
  the machine scope line in a seed).

## 23 Dec, machine page next step + ISO number (PM1)

- 1170 merged (19eb4f25). This PR: machine page PM section opens with `PmNextStep` (screens/v2/machine/pm-next-step.tsx,
  uses `pmTabOf`), and `usePmDoc` (screens/v2/pm-calendar/doc.tsx) puts the ISO number bar on the PM calendar and PM dates.
- Next PR, on local branch pm-year: "Year plan (Excel)" (PM25/26). It writes nothing; dates ahead are only projected.
- Nimish approved four new PM screens on 23 Dec: PM types (PM30/31) then day view (PM32) here; PM analytics (PM20) and
  Floor requests (PM11) in thread "Build PM analysis and floor requests" (migrations 0135-0139, ADRs 0315-0319).

## 23 Dec, PM tab faults (demo check of 1170)

- Done list reads `closedJobs(GET /pm/calendar)`; `notStarted` puts a raised job under Due now; Team keeps PM jobs (Nimish).
- `signoffPending` on occurrence replies and closed calendar jobs (tickets `pmTicketsAwaitingSignature`), for the flow
  board the Desk thread builds next. It owns desk/pm-tab and team-adapter from this merge on.
- "Breakdowns after PM" 43.6% on the demo checked with separate SQL: 34 of 78. A random day gives 42.3%.
- "Machine down" removed from PM at Nimish's word (07:07Z, ADR 0148 addendum): no `machineDown` on PM replies.

## 23 Dec, year plan Excel (PM25/PM26, ADR 0277)

- "Year plan (Excel)" on the PM calendar: screens/v2/pm-calendar/YearPlan.tsx + year-plan.ts; writer
  packages/shared/src/xlsx-table.ts (one styled Excel table). Tentative dates are projected in the browser, never saved.
- Not built: PM26's "Plan next year action" that saves the year's dates; ask Bhaven before building.
- Next: PM types (PM30/31, migrations 0121-0124, ADR 0278), then the day view (PM32).

## 23 Dec, check of every role

- `movePmDate(…, 'start')` in pm-dates/api.ts also starts the work (`beginWork`); every start button goes through it.
- `pmPlannedPeople` on a PM job's detail comes from the pm module through `setPmPlannedPeople` (tickets/ports.ts).
- Left as is: a technician may start a date that is agreed but not locked (ADR 0095).

## 23 Dec, PM types (PM30/PM31, ADR 0278)

- Table `pm_type` + `pm_plan.pm_type_id` (migration 0121). Rules: packages/domain/src/pm-rounds.ts. Server: plant
  `settings-pm-types.ts`, `machine-pm-types.ts`, pm `type-dates.ts` (nightly dates). Web: screens/v2/pm-types/.
- A row with no type is the full PM. Figures, year plan and one-a-day read the full PM only.
- A check (operator, or more often than every 7 days) has no dates and no job yet: ticking it is the next PR
  (migration 0122). Until then the calendar only counts checks.
- No types are set up on Cosmos or the demo: Bhaven gives the real list (PM31).

## 23 Dec, checks ticked at the machine (ADR 0278 addendum)

- Table `pm_check` (migration 0122), rule `canTickPmCheck` (packages/domain/src/pm-checks.ts), server pm/checks.ts, Floor
  screens/v2/floor/Checks.tsx. The calendar counts with `pmDayChecks(plans, range, ticksOf)`.
- Not built: a reminder when a check is left undone, and an Excel of the ticks. Ask Bhaven if he wants either.

## 23 Dec, a filed report keeps its wording (ADR 0276)

- `pm_report.asked` = {title, items}, written by `storedReport` (tickets/pm-report.ts) on filing. `pmPlanForTicket` and
  `askedOn` (reports/pm-pdf.ts) prefer it; older reports have none and read today's list.
- Next: the PM setup page per kind of machine (branch `pm-setup`, migration 0123).

## 23 Dec, PM setup per kind of machine (ADR 0278, second addendum)

- Server: pm/setup.ts (GET /pm/setup, PUT /pm/setup/:typeId|full; a refusal throws `SetupRefused` so nothing is half
  saved), plant/repo/pm-setup.ts, pm/type-dates.ts (`planFullDates` for full PMs with `starts_on`, `moveCovered`).
- Web: screens/v2/pm-types/ (View = the page, Who = machines and dates, Points, setup-model). `noValidate` on the
  machines form is needed: the kit's date field is `required`, and an empty "First date" would block every save.
- Left as is: turning a tablet across 1024 px redraws every Settings page, so a half-filled form there starts again.
- Next: Bhaven's real list of PMs per kind (PM31); a button to save next year's dates (PM26); a reminder for undone checks.
