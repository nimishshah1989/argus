# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review, batch 7 — this PR: rows 54 and 55 (the ticket half)

- Ticket (`screens/v2/ticket/View.tsx`): one column on every screen, in Bhaven's order: problem, note, status chips, machine, acknowledged; actions; Last time on this machine; Facts; Minutes; report; Full history; spares; Who worked on it; then lockout, likely causes, chat, sign-off, task, admin.
- SLA timers are parked: the card draws only on `/desk/<id>?sla=1`. The Desk list cards keep their timer line. The Park for later entry is the review thread's file (`park/model.ts`), asked of them.
- Seed `plan/ticket-bhaven-order-seed`: ADR 0210, RESERVED row (ADRs 0210–0219 for this thread), ticket scope rows, desk-order gallery lists, sla-timers e2e opens `?sla=1`.
- Done before: row 67 (PR 1025), rows 72/70 (PR 1026).

## Still open (this thread)

- Rows 69/71 (Work flow figures, Workload panel, sort, 8 h colour scale) built on a local branch, next PR.
- Batch 7: 56 Edit form, 58 + Add breakdown, 57 category picker, 51–53 log header/cards/table, 55 log timers, 83 photos.
- Desk rows 77 and 80 wait for Bhaven (proposal https://claude.ai/artifact/1CQq17BPToyxdqEawQsC2r).
