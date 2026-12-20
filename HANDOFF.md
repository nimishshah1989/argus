# HANDOFF

_Overwritten at the end of every session. Keep under 30 lines. Facts only._

**Updated:** 2026-12-20 · **By:** project thread "Rebuild the Desk per Bhaven's review" · **Branch:** claude/project-thread-fjdzs1

## Bhaven's review — this PR: rows 54, 55 (ticket half), 69, 71, 58

- Ticket (`screens/v2/ticket/View.tsx`, ADR 0210): one column, Bhaven's order (problem, note, status, machine; actions; Last time; Facts; Minutes; report; Full history; spares; who worked on it; then lockout, causes, chat, sign-off, task, admin). SLA timers only on `/desk/<id>?sla=1`; the review thread adds the Park for later entry.
- Work flow (ADR 0211): old figures in the old order (`work-flow/facts.ts`), Workload table (`workload.tsx`), day colour full at 8 h (`dayLevel`). Sort by hours NOT built: ADR 0110 §4 (nothing ranks people) — Nimish to decide.
- - Add breakdown (ADR 0212): `screens/v2/breakdown-add/` (model, Form, Page, AddLink), route `/analytics/breakdowns/new`, files `POST /api/v1/tickets/past`; needs `tickets.late_report`. New words: `breakdown-review` catalogue.
- Seed `plan/ticket-bhaven-order-seed`: ADRs 0210–0212, RESERVED row DeskB (0210–0219), scope rows, desk-order gallery + sla-timers e2e.

## Still open (this thread)

- Row 56 Edit form (reuse `BreakdownForm`; needs a server edit of the report — none exists, `correct` covers ticket fields only).
- Rows 57, 51, 52, 53, 55 (log half), 83 photos. Breakdown-log/Page.tsx: keep the review thread's `useKeptState` line.
- Desk rows 77 and 80 wait for Bhaven (proposal https://claude.ai/artifact/1CQq17BPToyxdqEawQsC2r).
