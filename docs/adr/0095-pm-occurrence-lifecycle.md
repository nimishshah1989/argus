# 0095 — A planned PM date walks from proposed to done, with production's agreement

Date: 14 Dec 2026 · Proposed in the thread "PM workflow" (T3); takes effect when the PR that adds it merges. It fills in what ADR 0082 left to the PM module: "which state may follow which is the PM module's rule, tested there".

## Context

- ADR 0082 gave the PM workflow two tables. `pm_occurrence` is one planned date of one plan on one machine, with a state and the facts of each state. `pm_assignment` is the people planned on it. Nothing wrote to them yet.
- Until now a PM existed only once it was a job: `pm.generate` works out the next due day from the plan's interval and raises a ticket on that day. Production learned of it when the technician arrived at the machine.
- Bhavin's plant plans the year ahead and agrees each date with production before the day. A date production has not agreed to is not done, and nobody is told why.
- The tables have no note columns, on purpose (ADR 0082 point 9), and the table budget is full. This decision adds no table, no column and no migration.
- The module manifest lets `pm` call `tickets`, never the other way round.

## Decision

1. **The stored states are the seven of ADR 0082 and no more.** `proposed`, `notified`, `confirmed`, `locked`, `done`, `missed`, `cancelled`. The allowed moves are one pure rule, `packages/domain/src/pm-lifecycle.ts`. The server locks the row, asks the rule, stores its answer.

   | Move           | Who                           | From                          | To                        |
   | -------------- | ----------------------------- | ----------------------------- | ------------------------- |
   | `notify`       | the daily run                 | proposed                      | notified                  |
   | `confirm`      | production                    | proposed, notified            | confirmed                 |
   | `propose_date` | production                    | proposed, notified, confirmed | confirmed, on the new day |
   | `move`         | maintenance                   | proposed, notified, confirmed | proposed, on the new day  |
   | `lock`         | maintenance                   | confirmed                     | locked                    |
   | `unlock`       | maintenance, while no job     | locked                        | confirmed                 |
   | `start`        | the daily run, or maintenance | locked (by hand: confirmed)   | locked, with its job      |
   | `done`         | the close of the job          | locked, with its job          | done                      |
   | `release`      | the cancel of the job         | locked, with its job          | locked, without a job     |
   | `miss`         | the daily run                 | any open state, no job        | missed                    |
   | `cancel`       | maintenance, while no job     | any open state                | cancelled                 |

2. **Production names a date, and that is its agreement.** When production refuses a date it must name another: a later working day, Monday to Saturday. The date becomes `confirmed` on that day and the maintenance head is told. There is no "refused" state: a refusal without a new date leaves maintenance with nothing to act on.

3. **A date maintenance moves is asked again from the start.** It goes back to `proposed` and loses its notice and its confirmation. The daily run sends the notice for the new day once, on its next run if the day is already inside the notice window. If production already knew the old date it is told of the move at once.

4. **A move to another day takes the people off the date.** They were planned for the old day. The new day has to be checked against the other PMs and the roster again, so the list is cleared and the audit entry names who was taken off.

5. **`locked` covers three stages; the API derives them.** `assigned` is locked with people and no job. `in_progress` is locked with its job raised and not closed. The table stores `locked` for all three, so no state is added to ADR 0082's CHECK.

6. **The job is raised on the day, not when the date is confirmed** (ADR 0082, Rejected). `start` raises the ticket through the tickets module's `raisePlannedTicket` on the `pm` channel, with the planned day as its scheduled day, and links it in `pm_occurrence.ticket_id`. The daily run does this for a locked date whose day has come. A maintenance person may start a confirmed or locked date by hand from the planned day less the plan's tolerance; a confirmed one is locked by the start.

7. **A date that reaches its day unconfirmed is not raised.** The maintenance head gets one message that day. After the plan's tolerance (`pmToleranceDays`) an open date with no job is `missed`.

8. **`done` follows the job.** The tickets module already tells listeners of every ticket write inside the write's transaction (the kernel's `contributeTicketListener`). The PM module registers one: a closed job makes its date `done` on the plant day of the close; a cancelled job gives the date back, still locked. The plan's `last_done_on` is moved by the ticket's own close, as before, and not a second time here. The kernel isolates a listener's failure from the ticket write, so the daily run also settles any locked date whose job is already closed or cancelled.

9. **The old generator does not schedule a machine twice.** A machine with an open planned date is raised from that date. `runPmGenerate` takes an optional `scheduledElsewhere` function and skips the machines it names. The composition root passes the PM module's answer. Without it the generator behaves as before.

10. **Every move is one audit entry.** Entity `pm_occurrence`, action `pm_occurrence.<move>`, with the state and the day before and after, the job, the acting person, and the reason when the person gave one. A change of people is one entry with the list before and after. The date's history in the API is read from the audit trail. A reason lives nowhere else.

11. **Who may act is the login's role.** Production: `supervisor`, `plant_head`, `admin`; a supervisor whose login has a cell answers only for machines of that cell. Maintenance planning: `head`, `admin`. Starting by hand: `technician`, `head`, `admin`. The rules are four functions beside the lifecycle rule in `packages/domain/src/pm-lifecycle.ts` (the package's `./pm-lifecycle` entry; its root API is frozen by a test), so the access map of ADR 0130 can replace them in one place.

12. **The notice window is a plant setting.** `pm_notice_days`, 1 to 60, default 15, written through `PUT /settings/pm_notice_days` by the head or the admin.

13. **Messages go through the notifications module**, with ids only: the notice to production (the supervisors of the machine's cell and the plant head), confirmed and new date to the maintenance head, a move to production, locked with people to those people, unconfirmed on the day to the maintenance head.

14. **The roster and the PMs meet through two ports** in `packages/shared/src/roster-port.ts`. The PM module implements `PmBlocksPort`: the people on a confirmed or locked date are taken that day. It consumes `RosterAvailabilityPort` before it puts a person on a date; until the planner provides it, the stub says everyone is free. A person cannot be on two confirmed or locked PMs of one day.

## Rejected

- **A `refused` state.** It needs a CHECK change in a merged migration's table and leaves a date that nobody owns.
- **New columns for "noticed on", "unconfirmed told on" or a note.** The notification's own key already makes a message once-only, the audit trail already holds who and why, and ADR 0082 kept notes out of these tables so that erasure reaches them.
- **A hook published by the tickets module for close and cancel.** The kernel's ticket listener is that hook already, runs in the same transaction and is used by two modules. A second one would be the same thing twice.
- **Letting a failed listener fail the ticket close.** A technician must be able to close a job even when the PM side has a fault. The daily run repairs the date.
- **Raising the job again every night after a person cancelled it.** The daily run reads the audit trail and raises a job once per date and day. After a cancel a person starts it again by hand, moves the date or cancels it.
- **Keeping the people on a date when its day moves.** A person could then stand on two PMs of one day without any check having run.
- **Idempotency keys on the new routes.** The state rule under the row lock already refuses a repeated move, and a repeated create meets the unique key. The key store belongs to the tickets module.

## Consequences

- `pm.advance` runs daily at 00:10 UTC, after `pm.generate`. Both take the clock as an argument.
- The route count in `apps/server/test/reply-contract.test.ts` rises by eleven. Threads that add routes in parallel will meet on that number when they merge.
- A cancelled or missed date keeps its row, and the table's unique key is plan, machine and day. A new date for the same plan and machine cannot be put on a day that already has a row, whatever its state.
- A reason typed by a person is free text in the audit trail. The trail is blanked for an erased person only where the entry is about that person (D30); a name typed into a reason is not found by erasure.
- A push about a planned date carries no ticket, so the phone cannot open the date from the message until the notifications module learns to carry another link.
- The people planned on a date do not become the crew of its job. The technician starts and joins the job as on every ticket.
- `packages/shared/src/audit.ts` lists `pm_occurrence` as an audit area, so the audit screen can filter on it.

## Unverified

- The roster port is a stub. No real roster has refused a person yet.
- The daily run was tested with a fake clock in one time zone (Asia/Kolkata), not across a zone change or a daylight-saving plant.
- A date that is confirmed but never locked gets no message on its day and is missed after the tolerance. Whether the maintenance head should be told is not decided.
- An open PM job that `pm.generate` raised before a machine got its first planned date is not linked to any date; the two can then exist side by side until that job closes.
- Nothing was load-tested. The daily run locks a plant's open dates inside the notice window in one transaction.
