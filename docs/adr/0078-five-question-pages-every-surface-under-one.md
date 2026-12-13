# 0078 — Five question pages: every surface under one question, each with only its own tabs

Date: 13 Dec 2026 · Decided by: Nimish (approved the map https://claude.ai/artifact/2cs4DA8dbZS9e5mdVmj3SL on 13 Dec, "Approve with my 3 recommendations"). Builds on ADR 0072 decision 5 (menu of five questions) and ADR 0075.

## Context

ADR 0072 renamed the menu as five questions, but each question still opened an old page with the old group's row of tabs. For example, MTTR and MTBF showed nine Breakdowns tabs, Manpower among them. Opening Manpower switched the row to the people tabs, so the way back disappeared. Some pages were in no question's row at all: Action Center, Team Focus, BD % and PM split, Category and cell, and Shift-calendar KPIs.

## Decision

1. Each question is one menu entry. Every page under it shows the same tab row, made only of that question's own tabs. No page shows another group's row.
2. Placement, in this order:
   - **What needs me now:** Today (the inbox), Action Center (nudges), Team Focus (owners).
   - **Why machines stop:** Breakdown explorer, Problems, Why-Why, Fix Finder, Breakdown log. The explorer is one tab for its four routes: MTTR and MTBF, BD % and PM split, Category and cell, Shift-calendar KPIs.
   - **Which machines hurt:**
     - Machines (the register; the machine page opens from it)
     - Age
     - OEM
     - Risk next (Bottleneck and forecast)
     - Compare
     - Footprint
     - Energy
     - Cell moves
   - **Is the team coping:** Manpower, Planned work (the PM calendar).
   - **How the month went:** Monthly, Annual, Money (Money Matters, money roles only), Forecast (Forecast Lab).
3. Nimish's three calls: the PM calendar goes under the team, Money Matters under the month, and Bottleneck under machines.
4. The Today side card "Team load" stays on Today. The question "Is the team coping" no longer has a tab that points into Today.
5. Every route stays the same. Only the menu, the tab rows and the search's section hints change.
6. The thirteen insights (GET /api/v1/analytics/insights) go on the question pages where they belong (ADR 0077 records how).

## Consequences

- From any page, the tab row shows where the reader is and how to get back.
- Dashboard sections that answer another question (Where the time goes, Machine data, Problems costing the most, Failing faster, the bubble chart, Machines by downtime, Breakdown overview) move in a later step. Until then they stay on Today.
- "Load" for the team, as a page of its own, comes with that later step.
