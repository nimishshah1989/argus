# 0431 — Leave requests: asked on the Desk, signed by the company's steps, away in scheduling

Date: 1 Jan 2027 · Thread "Add leave requests with approvals". Nimish: "we should have a leave application module similar to expenses; and there should be an approval metric, all of this customizable as a part of settings and then this leave system should talk to scheduling etc. as well."

## Decision

1. **A table, `leave_request`** (migration 0171): person, type code, first and last day, half day, days, reason, status (`waiting`, `approved`, `refused`, `cancelled`), the sign-off trail (ADR 0430), who filed it and whether for someone else. Never deleted by the app. A request has dates other modules ask about by range, so it cannot be a setting row.
2. **Leave types are a setting, `leave_types`:** `{ types: [{ code, label, daysPerYear | null }], yearStartsMonth }`. A company that set nothing has one type, "Leave", with no allowance, and years from January. Nothing is invented for a company: it names its own casual, sick or earned leave in Settings.
3. **Days are calendar days**, or 0.5 for a half day (one day only). A company's weekly off is not subtracted. A request counts in the leave year of its first day. Going over an allowance does not block: the signer sees it and decides.
4. **Who asks.** Anyone with their own login asks for themselves. A supervisor, head, plant head or admin may ask for any active person, because most workers have no login. A shared phone asks for nobody.
5. **Taking back.** The person, or whoever filed it, may cancel while it waits, or once approved until its first day.
6. **The reason is private** to the person, whoever filed it, the people who may sign or did sign it, and the admin. The away list (`GET /leave/team`) never carries it. Erasing a person clears their reasons (trigger `person_erased_scrubs_leave`).
7. **Scheduling.** Approved leave, not waiting leave, makes a person away:
   - `rosterAvailability` answers `available: false, reason: 'leave'` on those days, also on days the planner is not used, so PM assignment, PM clashes, next-best day and the PM day view refuse or skip the person without a change of their own.
   - `whoIsFree` and `whoIsOnMachine` leave them out; `plannedShifts` gives Floor Mode no shift to lock their phone by, and `fullLeaveDays` stops Floor Mode falling back to the usual shift on those days.
   - A half day keeps the person available with half the shift's minutes in roster availability; Floor Mode keeps the whole shift on a half day.
   - The leave module publishes `approvedLeaveBetween` and `onLeave` from its index; `modules/index.ts` wires it into the roster (`setApprovedLeave`).
8. **Pushes**: `leave.waiting` to everyone holding a role of the next step (never the person it is for), `leave.decided` to the person. Neither says who, when or why on the lock screen.

## Why

- Nimish's "talk to scheduling" is met where scheduling already asks: the roster's availability read was shaped in ADR 0100 with a `leave` reason it never had data for.
- Payroll (paid/unpaid deductions, encashment) is out: Uptimo is a maintenance tool, and a wrong rupee figure there is worse than none.
