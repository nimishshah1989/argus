# ADR 0231: Desk uses the full width on a desktop

- **Status:** accepted (Nimish, 21 Dec 2026, layout plan approved on the decision card; mockup after-desk-desktop.png)

## Context

Nimish (21 Dec): on a desktop the Desk opens like the phone app, a 720 px column with one queue at a time and the tab
bar at the bottom.

## Decision

1. From 1024 px wide the Desk takes the page width. Open shows Breakdowns, Tasks and Work side by side, each under its
   own heading; the segment buttons that switch queues on a phone are not drawn. Mine shows its three lists side by side.
2. The Desk tab bar (Open, Mine, Team, Report, Live) sits at the top as a row of labelled tabs instead of the bottom bar.
3. Below 1024 px nothing changes: one queue at a time behind the segment buttons, the bottom tab bar.
4. The markup is the same at every width; only CSS changes the layout, so a phone and a desktop read the same data.

## Consequences

- e2e specs that tapped a segment button now call `openQueue` (`apps/web/e2e/desk-queue.ts`), which taps only on a
  phone-sized page; checks that a queue is hidden after switching run only on a phone. Changed on the plan seed.
