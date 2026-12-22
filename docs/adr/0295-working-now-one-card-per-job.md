# 0295 — Working now shows each job once; a closed row never repeats its machine

Date: 22 Dec 2026 · Thread "Rebuild the Desk per Bhaven's review". Bhaven's demo-app test notes (22 Dec), notes D5
and D8.

## Context

- **D5.** Desk > Team > Working now drew one row per person on a job (S28), so a job with a lead and a helper
  appeared twice, once under each name. Bhaven wants each job once, with its machine, state and time, and everyone
  on it with their role (Lead, Primary, Support). The Live board (review row 88) listed the people on a stop by name
  only.
- **D8.** On Desk > Mine > Closed last 30 days the card of a closed job printed its machine twice ("VC-01" on two
  lines). Cause: the shared row builder (`team-adapter.ts` `row()`) used the machine as the detail line whenever the
  section gave none, and the closed and cancelled rows gave none. The same repeat was on Team > Closed last 30 days
  and Team > Cancelled last 24 hours. Open, In progress, Waiting and the Live board were not affected.

## Decision

1. Working now draws one card per job: ref, machine, the state pill (In progress / Paused · reason) and the job's
   hands-on minutes on the right; under it one line per person, "Name · Role · their minutes", the lead first. Busiest
   job first, then paused jobs, longest wait first (order unchanged). The model keeps its per-person rows (`working`,
   `paused`, the takeaway reads them); `jobsOf()` folds them for the view.
2. The Live board's "On it:" line names each person with their role: "Asha (Lead), Vikram (Support)".
3. A row's second line is never the machine. A closed job's is the problem and the repair time ("Spindle noise ·
   Repair 1 h 20 min"); a cancelled job's is the problem. Waiting (wait reason) and Not started (problem) are unchanged.

## Consequences

- The Team control-order test reads TKT-0414 once, with both people on its card.
- No server or data change.
