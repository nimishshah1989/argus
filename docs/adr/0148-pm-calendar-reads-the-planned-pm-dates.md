# 0148 — The PM calendar and PM compliance read the planned PM dates

Date: 15 Dec 2026 · Decided by: Nimish (15 Dec: the 435 real PM dates loaded by PR 985 are the PM truth; PM opens on PM dates, PR 987; "build it properly, with no patchwork"). Plan: `pm-dates/calendar-reads-occurrences-plan.md` in the project files.

## Context

ADR 0095 made a planned PM date (`pm_occurrence`) walk from proposed to done with production's agreement, and PR 985 loaded the plant's 435 real dates (16 done, 187 missed, 232 proposed) onto 129 plans; the 125 old plans were switched off. The PM calendar (`GET /pm/calendar`, ticket 50a) still built one projection per machine from the active plans plus the open PM jobs, so on staging it showed 13 jobs. The compliance figures (ticket 50b) judged PM work orders only; the loaded dates have no work orders, so both figures read 0 of a few.

## Decision

1. **The planned PM date is the truth.** The calendar shows every date of the range that is not cancelled, each as itself (its id, stage, day, plan tolerance). A machine with no open date anywhere falls back to its effective plan's next due, as before. An open PM job no date holds (history from before ADR 0095) still shows as itself; a job a date holds shows once, as its date.
2. **The calendar read moves into the pm module.** `GET /api/v1/pm/calendar` keeps its address and its gate (`analytics.read` roles) and is served by `pm/calendar.ts`. The tickets module may not call pm, so the move of an open PM job (`POST /pm/reschedule`, which asks whether the day is full) reads the calendar through a port the module index wires (`setPmCalendar`, the same pattern as `setRosterAvailability`).
3. **A drag on a date moves the date, not a ticket.** It is the date's own `move` (ADR 0095: allowed from proposed, notified or confirmed; production is asked again; a locked, running, done or missed date is not draggable). A plan's projection (a machine with no date) and a job no date holds keep their old move through `POST /pm/reschedule`, with its Monday–Saturday, tolerance and full-day rules; adding a date by hand stays on PM dates. Who may drag is `pm.plan` (head, admin), the capability of the moves it now makes.
4. **Day load.** Only PMs still to do hold a day: a done or missed date prints but neither crowds its day nor fills it for a move. Dates up to 15 days (the widest tolerance) outside the range are read so a day at the edge is judged on its true load.
5. **Compliance.** The engine gets the plant's dates (`EngineData.pmDates`, read through the pm module; `analytics` may now call `pm`, and `pm_occurrence` joins the figures' data stamp). PM compliance = dates done inside their plan's tolerance ÷ dates judged; a missed date is not done (overdue); an open date is pending until its tolerance has passed; a cancelled date is a change of plan and is not judged. Schedule compliance = dates done by the end of their planned Monday–Sunday week. A PM job a date holds is judged through the date only; a planned-channel job no date holds keeps ticket 50's rule. The drill opens the work orders behind the visits; a date with no job has none (the figure was already `mixed`). The audit pack's PM register reads the same rows.
6. **Contract.** `pmCalendarItemSchema` gains `occurrenceId` and `stage` (both null for a projection or a job no date holds); `status` keeps its two words (`open` while a job is raised and not ended). `pmOccurrenceReplySchema` gains `intervalDays` (the plan's) and `lastDoneOn` (the machine's newest done date, or the plan's own record when newer), which PM dates prints as "How often" and "Last done".

## Consequences

- On staging the calendar shows the loaded dates and the figures read the 16 done and 187 missed dates, so PM compliance drops to its true, low value. That is the point.
- The calendar's chips gain two states in the kit (`CalendarEvent.ended`: done in the gain colour with a tick, missed in the loss colour with a cross); a planned chip's icon becomes a wrench so the tick means done only.
- Existing tests that build a calendar item, a move or a date reply gain the new fields; no assertion about behaviour changed.
- The engine's figure changes with the code, and the data stamp carries the build, so every plant's figures recompute on deploy.

## Addendum, 23 Dec 2026: colours by where a PM stands (Nimish)

- Every PM chip, the job list's status and the PM dates list read one phase: waiting for approval (amber, clock:
  proposed or notified), agreed (blue, flag: confirmed, locked, assigned), being worked (blue, wrench), done (green,
  tick), late or missed (red, alert: missed, or past its last allowed day and not done). A plan's projection waits;
  an open job no date holds is agreed. The calendar carries a key with each colour, icon and word.
- **Machine down.** A PM that is due (its allowed window has opened) or late, on a machine with an open breakdown,
  shows red with a stop icon and "Machine down (BD-…)". The calendar reply names that breakdown (`machineDown`).

## Addendum, 23 Dec 2026: one PM compliance figure, machine down everywhere

- PM compliance is the engine's `pm-compliance` figure on every page. PM dates reads it with the calendar's own
  query (same key, same years of data), so the two pages never show two numbers at one moment. The "How PM went"
  section no longer prints its own on-time rate (it counted only stored dates, so a plant whose PMs were closed as
  jobs read 0 %); its first tile counts the missed dates instead.
- Every PM date reply carries `machineDown` by the calendar's rule (due or late, not done, open breakdown), so PM
  dates, its overdue list and a date's own page read "Machine down" as the calendar does.
- A frequency's steps are whole months of 30 days (90 days is every 3 months); a plan a day or two off a step of a
  month or more reads as that step.

## Addendum, 23 Dec 2026, later: "Machine down" leaves PM (Nimish)

- Nimish: "in PM; machine down doesn't make sense, we can remove that". The two "Machine down" rules above are
  withdrawn. A PM always shows its own stage, and red means late or missed only. `machineDown` leaves the calendar and
  date replies. A breakdown shows on the Live board, the Desk's Open tab, the Breakdown log and the machine's page.
