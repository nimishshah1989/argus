# 0450 — Plant tasks not tied to a machine, with a calendar-style repeat

Date: 1 Jan 2027 · Thread "Plan tasks not linked to machines". Migration 0180.

## Context

Nimish, 1 Jan 2027 08:21Z: companies need "misc tasks or recurring tasks which might not be linked to any machines;
like kaizen, tooling, cleaning", some with a checklist, assigned and closed out, kept "as audit trails", recorded by
the worker "with status, reports, voice notes", part of ticket and workflow management and "not allocated to
analytics". 08:28Z: "it need not just be a routine; it can be a singular task as well - we should create an ability
within a task itself to schedule it, recurrence etc. like we have in a calendar".

What exists: a ticket of kind `general` is already a work request with no machine (`WR-` number, location, work type),
raised from the Floor's Other work; it has start, pause, close, crew, chat with photos and voice notes, and history.
PM plans, dates and checks (`pm_plan`, `pm_occurrence`, `pm_check`) all require a machine. The General Work screen
kept off since 20 Nov is Bhavin's analytics page of work requests, not a task tool. Every ticket enters the analytics
engine through one loader, and a closed machine-less `general` ticket already counts there as a plant event (power or
air failure), so "leave out every machine-less ticket" would change figures.

## Decision

1. A plant task is a work-request ticket (kind `general`) raised through a new channel, `task`. It is neither a
   breakdown channel nor planned machine work (`PLANNED_CHANNELS` stays `pm`, `inspection`), so the SLA clock, drift,
   escalation and PM compliance already pass it by. Start, pause, close, crew, chat, photos, voice notes and history
   are the ticket's own; nothing is rebuilt.
2. One New task form makes every task. Its Repeat box works as a calendar's: does not repeat, daily, weekly on chosen
   days, monthly on a date (31 means the month's last day) or on the nth / last weekday, every N days, weeks or months,
   ending never, on a day, or after N times. A one-off task is "does not repeat".
3. A repeating task is a `task_series` row: the rule and the template (title, place, category, checklist, photo and
   sign-off flags, due time, person and backup). A nightly job raises each day's task as its own ticket, one per series
   and day (unique index), pointing back with `ticket.task_series_id`. Days still to come are worked out from the rule,
   never stored, so changing a rule needs no clean-up.
4. Changing or stopping a repeating task asks, as a calendar does, "this one only" or "this and all future ones". This
   one only takes the day out of the rule (and raises the changed day as its own task); all future ones ends the old
   series the day before and starts a new one from that day (`split_from_id`), sharing out an "after N times" count.
   Tasks already raised stay exactly as they were, for the audit trail.
5. A person on approved full-day leave (the leave module's `onLeave`) or who has left is passed over: the task goes to
   the backup, else it is raised unassigned for the supervisor. The raise event records why.
6. The checklist is copied onto the ticket (`ticket.task_detail`) and answered in place; each answer is a ticket event.
   A task with a checklist closes only when every point is answered. A task that needs a photo closes only with one.
   "Checked by" after close uses the shared approval steps with kind `task`.
7. Tasks never feed a figure: the analytics loader drops every `task` ticket before the engine sees it, so downtime,
   MTTR, MTBF, PM compliance, the Breakdown log, Work Flow's maintenance minutes, the monthly and annual reports and the
   insights are unchanged by any task (a test adds tasks and compares every computed figure). The audit record is the
   ticket history plus a Tasks register (done, late, by whom) with an Excel download. It is a log, not a KPI.
8. Categories are the plant's own list, `task_category`; nothing is invented for a plant beyond a starter set it can
   edit (Kaizen, Tooling, Cleaning, 5S, Safety).
9. Whoever a task is assigned to may start, pause, resume, update, tick the checklist of and close that one task,
   whatever their role, operators included (coordinator's call from Nimish's words, 1 Jan 2027). The extra rights are
   added only to that command, only on a `task` ticket assigned to the acting person, and only for a login that raises
   tickets; breakdown, PM and other people's tasks are unchanged (a test proves an operator is still refused there).
   On a shared floor phone the acting person is the one chosen with Change person, never the shared login.

## Effect

One table (`task_series`), two nullable columns on `ticket`, one wider channel rule. The General Work analytics screen
stays off. Screens (New task in Desk Open's action slot, tasks inside the Desk Work card with a full Plant tasks page and Excel, Desk Mine, "Today's tasks" on top of Floor My complaints) follow with pictures from the running app for
Nimish's approval before they merge.
