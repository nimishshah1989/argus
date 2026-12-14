# 0098 — The next-best date for a refused PM, and three PM figures from the planned dates

Date: 14 Dec 2026 · Proposed in the thread "PM workflow" (T3); takes effect when the PR that adds it merges. It builds on ADR 0095 (the lifecycle of a planned PM date) and follows ADR 0083 (Bhavin's tool is the spec).

## Context

- ADR 0095 point 2: when production refuses a planned PM date it must name another working day. Today it guesses. A day that looks free to production can be the day the cell's other machine is down for its PM, or a day with no maintenance person free.
- Bhavin's tool already answers "which day instead" (`pmNextBest`, with `pmSmart` for the whole plan). His rule: look at the days around the ideal date inside the tolerance; a day is free when it is a PM working day, under the daily PM limit, and the machine has no other PM that day (within 14 days in `pmSmart`); a free day costs 10 per day of shift, 3 more on a Saturday, 1 more when it is earlier; the cheapest wins; when nothing inside the tolerance is free, three times the tolerance is searched. He shows why a day was picked in one sentence.
- The product knows three more things than his tool: the open tickets of the machine, the other PMs of the machine's cell, and who is free (the PM assignments and the roster port of ADR 0095).
- The product has PM figures already, all read from PM jobs (tickets): PM compliance (`packages/domain/src/analytics/pm-compliance.ts`, ticket 50) and insight 7 "Did the PM work" (`packages/domain/src/insights/pm-effect.ts`). A planned date that never became a job (missed, or never confirmed) is invisible to both. `pm_occurrence` knows those dates.
- The module manifest does not let `analytics` call `pm`, and lets `pm` call `tickets`. No table, column or migration is added.

## Decision

### The next-best date

1. **One pure rule, `packages/domain/src/pm-next-best.ts`, and one read, `GET /api/v1/pm/occurrences/:id/next-best`.** The rule in three sentences: A day is free when it is a working day after today (Monday to Saturday) other than the refused date, the plant is under its daily PM limit, no other PM is planned in the machine's cell, the machine has no other planned PM within 14 days and is not down, and at least one maintenance person is free. Each free day costs 10 per day away from the refused date, 3 more on a Saturday and 1 more when it is earlier, and the three cheapest are offered, best first. Only the days inside the plan's tolerance are looked at, unless none of them is free; then three times the tolerance is searched and the answer says so.

2. **The facts, and where each comes from.** One read per fact for the whole window, never one per day.

   | Fact                         | Rule                                                                                                                                        | Read from                                                                                |
   | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
   | Working day                  | Monday to Saturday                                                                                                                          | `PM_WORKING_DAYS`, the constant the PM calendar already uses                             |
   | Daily limit                  | The plant's other planned PMs that day are fewer than the limit                                                                             | `PM_CAP` (one a day), the calendar's constant; open `pm_occurrence` rows of the day      |
   | A PM job without a date      | Counts as a planned PM of its day, as the calendar counts it; a job that belongs to a date is that date, counted once                       | the tickets module's `pmTicketsForCalendar`                                              |
   | Same cell                    | No other planned PM on a machine of the same cell that day; a machine without a cell shares none                                            | the machines of those dates                                                              |
   | The machine's own PMs        | None less than 14 days from the day, before or after                                                                                        | the same dates, read 14 days wider                                                       |
   | A maintenance person is free | An active person of the maintenance team who is not on a confirmed or locked PM that day and not marked unavailable by the roster           | `activePeople`, `pmBlocks`, the `RosterAvailabilityPort`                                 |
   | The machine is not down      | No open breakdown expected back on that day or later; with no expected day (or one that has passed), today and the next 2 days are left out | the tickets module's `openBreakdownsOfMachine` (`ticket.expected_back_at`, where filled) |

3. **The reasons are facts, not a sentence.** Each offered day carries its shift in days, earlier or later, Saturday, whether it is outside the tolerance, the plant's PMs that day and the free people. The screen writes the sentence, in Bhavin's words. With nothing free the reply has `found: false`, a reason (`all_taken`, or `no_working_day` when no working day after today is in reach) and the count of working days taken by each cause. A day taken for several causes is counted under the first of: machine down, machine's PM near, cell busy, day full, nobody free.

4. **`propose-date` stays free.** Production may name any later working day (ADR 0095). The suggestions are advice; the move does not read them.

5. **Who may ask:** everyone who reads the planned dates; a supervisor whose login has a cell only for machines of that cell, as for the answer itself (`canSuggestPmDate`, beside the other role rules). Only a date that can still be given another day by production (proposed, notified, confirmed, no job) has suggestions; any other is a 409.

6. **A breakdown, for the PM workflow, is a ticket of kind `stopped` or `support` that is not a task under another ticket.** Planned work and work requests are kind `general`. The tickets module publishes two reads with this one definition: the open breakdowns of a machine, and the breakdowns reported on a set of machines between two days.

### The PM figures

7. **Three figures, computed by the PM module from `pm_occurrence`,** by pure functions in `packages/domain/src/pm-figures.ts`, returned by `GET /api/v1/pm/figures?from&to` (a period of planned days, a year at most). Readers: supervisor, head, plant head, admin, plant-wide, as the list of planned dates is.

8. **PM on time** is the dates done inside their tolerance, out of the dates that are decided: done (on time, early, late), missed, or still open after the tolerance. A date still inside its tolerance and a cancelled date are counted and not judged. With nothing decided the percentage is null. The judgement of one date is `pmOutcomeOf`, the function that already judges a PM job for PM compliance; it is not copied. This is Bhavin's `pmStat`: inside the tolerance is on time, outside it late or early, not done after the tolerance is overdue.

   How it relates to **PM compliance** (ticket 50, unchanged): the same arithmetic and the same one-decimal rounding (`pctOf`, now exported), on a different population. PM compliance judges PM jobs by their scheduled day, so it cannot see a date that never got a job, and it counts a cancelled job past its tolerance as a miss. PM on time judges planned dates, so a missed or never-confirmed date counts against the plant, and a date maintenance cancelled does not. For a plant where every date becomes a job on its day and none is cancelled the two agree.

9. **The overdue list** is every open date whose planned day is before today, oldest first, whatever the period: machine, cell, planned day, days overdue, state and stage, whether it is past its tolerance and whether its job is already raised. The missed dates of the period are a separate list.

10. **Breakdowns after PM** is, for each date of the period that was done, the breakdowns reported on the same machine from the day after it was done to 14 days after. It returns the rows, the count per machine and in total, and the share of done PMs that were followed. **The window is 14 days, not the 7 the ticket proposed:** insight 7 already defines "a breakdown after a PM" as within 14 days, and one product with two windows would show two answers to one question. The constant (`AFTER_PM_DAYS`), the window test and the rule that a PM is judged only once its 14 days are over are now three exported pieces of `pm-effect.ts`, used by both. Insight 7 keeps what is its own: it reads closed PM jobs and old PM-coded history, counts breakdown reports rather than tickets, and compares the share with chance.

## Rejected

- **An optimiser or a score with weights** (criticality, load per person, spare stock). Nobody could say in three sentences why a day was offered, and Bhavin's planners already trust his three numbers.
- **Making `propose-date` accept only an offered day.** Production knows things the system does not (an order, a customer visit). ADR 0095 lets it name any working day.
- **Storing the suggestions.** They are a read of facts that change by the hour.
- **Filling up to three days by widening when fewer are free inside the tolerance.** A day outside the tolerance is offered only when there is no day inside it, as in his tool.
- **Taking the plant's holidays into account** (his `pmSkip`). The product has no holiday list yet; when it has, it is one more fact per day.
- **Every active person as "the people who can do a PM".** The assignments route accepts any active person, but with production's operators in the count a day would never be without a free person. The maintenance team is the population.
- **A second definition of on time, or of the window after a PM, in the PM module.** Both existed; they are reused.
- **Changing the PM compliance figure or insight 7 to read planned dates.** The analytics module may not call the PM module, and the existing screens are not part of this ticket.
- **Limiting a supervisor to the cell's dates in the figures.** The list of planned dates is plant-wide for every reader; the access map (ADR 0130) is where that changes, in one place.

## Consequences

- Two routes: the count in `apps/server/test/reply-contract.test.ts` rises from 172 to 174.
- With one PM a day as the limit, a day that has any other planned PM is full whatever its cell and whoever is on it. The cell and the people decide a day only where no PM is planned (the roster) or once the limit is a plant setting above one. `pmNextBestFor` already takes the limit as an argument.
- The domain package gets two entries, `./pm-next-best` and `./pm-figures`; its root API stays frozen.
- The tickets module publishes `pmTicketsForCalendar`, `openBreakdownsOfMachine` and `breakdownsReportedBetween`.
- An open breakdown is the only ticket fact the rule reads. An open inspection or work request on the machine does not move a PM.
- The overdue list has no cap. A plant that never settles its dates gets a long list; the daily run marks a date missed after its tolerance, so in a running plant it holds the last few days.
- A breakdown imported from old history counts as a breakdown after a PM when its day falls in the window.
- The glossary has four new terms: next-best date, PM on time, overdue PM, breakdowns after PM.

## Unverified

- The roster port is still the stub of ADR 0095: in production everyone is free until the planner provides it. The test replaces it.
- `ticket.expected_back_at` is filled only when a person gives an expected day on a pause or an update. How often that happens in a real plant is not known; without it the rule falls back to "down today and the next 2 days", which is a guess at how long a stopped machine stays stopped.
- The 14-day gap between a machine's PMs is his constant for his plant's plans. A plan with an interval under 28 days (his "weekly" plans, which he exempts from the daily limit) would rarely find a day; the product has no such plan today and the rule does not treat one specially.
- One time zone (Asia/Kolkata) in the tests.
- Not load-tested. The figures read every date of the period and every open date before today in two queries.
- No screen uses either route yet.
