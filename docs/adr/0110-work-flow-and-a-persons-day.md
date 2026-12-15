# 0110 — The Work Flow page and a person's day are read from what tickets already record

Date: 14 Dec 2026 · Thread T6 of the 14 Dec build ("Show each person's working day"). Asked for by Nimish on 14 Dec (build all of the deep plan; Bhavin's tool is the spec, ADR 0083).

## Context

- Bhavin's tool has a Work Flow page (`renderFlow` in v10.5.6): response and repair, where the downtime goes, who was engaged (people by day), a day view with one bar per person from midnight to midnight, when complaints come, who fixes what, workload, longest to start, and why work was paused. It reads his phone server's tickets, their events and each person's stretches of work.
- Argus records the same things and no screen read them: `work_segment` (one row per person per stretch), the ticket's stored split (`response_min`, `active_min`, `wait_min`, `vendor_min`, `handover_wait_min`, `downtime_min`), and `ticket_event` pauses with a reason code.
- The table budget is full (D17, ADR 0082).

## Decision

1. **No table, no migration.** `@uptimo/domain/workflow` computes everything per request from `ticket`, `ticket_event` and `work_segment`, read through the tickets module (`repo/workflow.ts`). It sits beside the insight layer and adds nothing to the figure registry. `GET /api/v1/analytics/work-flow?month=&day=` serves it to supervisors and above (`canAnalytics`).
2. **A day is the plant day, tiled.** `personDay` paints the day minute by minute and returns blocks that never overlap and always add up to the whole day: 1,440 minutes where the clocks never change (India), 1,380 or 1,500 on a day they do. Block kinds:
   - `work`: a stretch of theirs was running. Two of their stretches at once: the later one owns the minutes, and the doubled minutes are reported as `overlapMin`, never counted twice.
   - `long`: the part of a stretch beyond four hours, which may never have been stopped (his rule and his number). Shown apart and not added to hours worked.
   - `paused`: they paused a job and it had not been resumed, while nothing else of theirs ran. It carries the reason code. It says the job waited, not what the person did.
   - `nothing`: nothing logged. `ahead`: later than now.
3. **A gap is a gap.** Time with nothing logged is called "nothing logged", in his words: it can be a break, a meeting, work done without the app or time off shift. The brief for this thread said "idle"; the page never does, and nothing fills a gap in.
4. **People are listed by name. Nothing ranks them.** His page offers "Sort: Hours logged"; this page does not, and has no best, worst, top or bottom. Hours per person are shown because a supervisor needs them, in name order. ADR 0076 holds: the layer reads no problem text, note or typed reason at all, so there is nothing to redact; a ticket is its reference and its place.
5. **Breakdown figures count live breakdowns only**: a stopped machine raised in the app, not cancelled. History rows have no clock times and planned jobs are not breakdowns. Hours logged count every kind of work, PM jobs included.
6. **The response and hands-on figures say how many rows had a time** (`coverage: { rows, of }`), so a median over 4 timed breakdowns of 40 never reads like one over 40. The downtime split says how many closed breakdowns had a downtime recorded; inside those, a part the ticket did not record counts as zero and its minutes fall under "other / not recorded". Pauses are counted, not timed, so they need no coverage.
7. **"Right now"** is added above his panels: who is on what, what is paused and why, what waits for production's sign-off, what nobody has started. It is the same rows read at this instant.

## Where this departs from his page

- His breakdown figures count CNC machines only and send the rest to their own pages. This counts every live breakdown. A segment filter can narrow it later.
- No sort by hours (point 4).
- A pause is counted by its reason code and shown with the plant's label. His page counts the text people typed.
- "Waiting for sign-off" lists breakdowns closed in the last seven days whose sign-off has no answer. Whether the plant's time limit has passed is the accountability module's rule and is not repeated here.

## Rejected

- A `person_day` table filled by a job. It would be a second copy of `work_segment` that can drift, and the budget is full.
- Filling gaps from the roster ("on shift, so idle"). The roster says who was planned, not what they did.
- Counting the part beyond four hours as work. One forgotten Stop would outweigh a week.

## Consequences

- The page costs one read of the month's tickets, events and stretches per request. Serve it from a kept run if a plant's month passes a second.
- Before the floor uses Start and Stop every time, most of a day is "nothing logged". The page says what that means; it is the truth about the data, not about the person.
- Not verified on real stretches: staging holds imported tickets with no `work_segment` rows, so the people panels are empty there until live work is logged.
